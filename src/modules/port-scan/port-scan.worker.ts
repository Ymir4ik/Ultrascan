import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PortScanTask } from '../scheduler/entities/task.entity';
import { Target } from '../targets/entities/target.entity';
import { PortSnapshot } from './entities/snapshot.entity';
import { Cve } from '../cve-sync/entities/cve.entity';
import { ShellUtil } from '@common/utils/shell.util';
import { ConfigService } from '@nestjs/config';
import * as xml2js from 'xml2js';

export interface NmapPortResult {
    port: number;
    protocol: 'tcp' | 'udp';
    state: string;
    service?: {
        name?: string;
        product?: string;
        version?: string;
        extrainfo?: string;
    };
}

@Injectable()
export class PortScanWorker {
    private readonly logger = new Logger(PortScanWorker.name);
    private readonly parser = new xml2js.Parser({ explicitArray: false });

    constructor(
        @InjectRepository(PortScanTask)
        private readonly tasksRepo: Repository<PortScanTask>,
        @InjectRepository(Target)
        private readonly targetsRepo: Repository<Target>,
        @InjectRepository(PortSnapshot)
        private readonly snapshotsRepo: Repository<PortSnapshot>,
        @InjectRepository(Cve)
        private readonly cveRepo: Repository<Cve>,
        private readonly configService: ConfigService,
    ) {}

    async processTask(task: PortScanTask): Promise<void> {
        const startTime = Date.now();

        try {
            const target = await this.targetsRepo.findOne({ where: { id: task.ip_id } });
            if (!target) {
                throw new Error(`Цель не найдена для задачи #${task.id} (ip_id=${task.ip_id})`);
            }

            this.logger.log(`Сканирование ${target.ip_address} (задача #${task.id})`);

            //Защита от shell-инъекции: ip_address уже прошёл проверку при добавлении, но дополнительно валидируем перед подстановкой в команду
            if (!ShellUtil.isIpAddress(target.ip_address)) {
                throw new Error(`Некорректный IP-адрес в БД: ${target.ip_address}`);
            }

            const timeout = Number(this.configService.get('SCAN_TIMEOUT_MS', 120000));
            const nmapPath = process.platform === 'win32'
                ? '"C:\\Program Files (x86)\\Nmap\\nmap.exe"'
                : 'nmap';

            const command = `${nmapPath} -sV --top-ports 100 -oX - ${target.ip_address}`;

            const { stdout } = await ShellUtil.execute(command, { timeoutMs: timeout });

            const ports = await this.parseNmapXml(stdout);
            this.logger.log(`Найдено открытых портов: ${ports.length} на ${target.ip_address}`);

            if (ports.length > 0) {
                const snapshots: PortSnapshot[] = [];

                for (const portData of ports) {
                    const snapshot = this.snapshotsRepo.create();
                    snapshot.ip_id = target.id;
                    snapshot.target = target;
                    snapshot.port_number = portData.port;
                    snapshot.protocol = portData.protocol;
                    snapshot.service_name = portData.service?.name;
                    snapshot.version_string = this.buildVersionString(portData.service);
                    snapshot.product = portData.service?.product;
                    snapshot.version = portData.service?.version;
                    snapshot.extrainfo = portData.service?.extrainfo;
                    snapshot.task_id = task.id;

                    //Сопоставление с CVE по строке версии
                    const matchedCve = await this.findBestCveMatch(snapshot.version_string);
                    if (matchedCve) {
                        snapshot.matched_cve_id = matchedCve.cve_id;
                        snapshot.cve_match_metadata = {
                            cvss_v3_score: matchedCve.cvss_v3_score,
                            severity: matchedCve.cvss_v3_severity,
                            matched_at: new Date().toISOString(),
                        };
                    }

                    snapshots.push(snapshot);
                }

                await this.snapshotsRepo.save(snapshots);
                this.logger.log(`Сохранено снапшотов: ${snapshots.length} для ${target.ip_address}`);
            }

            //Обновляем дату последнего сканирования
            target.last_scanned_at = new Date();
            await this.targetsRepo.save(target);

            task.status = 'completed';
            task.finished_at = new Date();
            task.duration_ms = Date.now() - startTime;
            task.metadata = { ...task.metadata, ports_found: ports.length };

        } catch (error: any) {
            this.logger.error(
                `Сканирование завершилось с ошибкой (задача #${task.id}): ${error.message}`,
                error.stack,
            );
            task.status = 'error';
            task.error_message = error.message;
            task.finished_at = new Date();
            task.duration_ms = Date.now() - startTime;
        } finally {
            //Всегда сохраняем финальный статус задачи
            await this.tasksRepo.save(task);
        }
    }

    private async parseNmapXml(xml: string): Promise<NmapPortResult[]> {
        const result = await this.parser.parseStringPromise(xml);
        const ports: NmapPortResult[] = [];

        const nmaprun = result?.nmaprun;
        if (!nmaprun) return ports;

        //Хост может быть одним объектом или массивом (при сканировании нескольких IP)
        const hostRaw = nmaprun.host;
        if (!hostRaw) return ports;

        const host = Array.isArray(hostRaw) ? hostRaw[0] : hostRaw;

        const portsContainer = host?.ports;
        if (!portsContainer?.port) return ports;

        const portList = Array.isArray(portsContainer.port)
            ? portsContainer.port
            : [portsContainer.port];

        for (const port of portList) {
            const state = port?.state?.$?.state;
            if (state !== 'open') continue;

            const service = port?.service?.$;

            ports.push({
                port: parseInt(port.$.portid, 10),
                protocol: port.$.protocol as 'tcp' | 'udp',
                state,
                service: service
                    ? {
                        name: service.name,
                        product: service.product,
                        version: service.version,
                        extrainfo: service.extrainfo,
                    }
                    : undefined,
            });
        }

        return ports;
    }

    private buildVersionString(service?: NmapPortResult['service']): string {
        if (!service) return 'unknown';

        const parts = [service.product, service.version, service.extrainfo]
            .filter(Boolean)
            .join(' ')
            .trim();

        return parts || service.name || 'unknown';
    }

    private async findBestCveMatch(versionString?: string): Promise<Cve | null> {
        if (!versionString || versionString === 'unknown') return null;
        const tokens = versionString
            .toLowerCase()
            .split(/[\s.\-_/]+/)
            .map(t => t.trim())
            .filter(t => t.length >= 2 && !/^\d+(\.\d+)*$/.test(t))
            .slice(0, 10);

        if (tokens.length === 0) return null;

        //Порог совпадений
        const matchThreshold = Math.min(2, tokens.length);

        try {
            const tokenConditions = tokens
                .map((_, i) => `LOWER(c.description) LIKE :token${i}`)
                .join(' OR ');

            const tokenParams = tokens.reduce(
                (acc, token, i) => ({ ...acc, [`token${i}`]: `%${token}%` }),
                {},
            );

            const candidates = await this.cveRepo
                .createQueryBuilder('c')
                .where(tokenConditions, tokenParams)
                .orderBy('c.cvss_v3_score', 'DESC')
                .limit(10)
                .getMany();

            //Финальный фильтр: требуем совпадения минимум matchThreshold токенов
            const matched = candidates.filter(cve => {
                const desc = cve.description.toLowerCase();
                const matchCount = tokens.filter(t => desc.includes(t)).length;
                return matchCount >= matchThreshold;
            });

            return matched[0] ?? null;

        } catch (error: any) {
            this.logger.warn(`Ошибка поиска CVE для "${versionString}": ${error.message}`);
            return null;
        }
    }
}
