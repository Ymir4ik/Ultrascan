import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { PortSnapshot } from '../port-scan/entities/snapshot.entity';
import { Cve } from '../cve-sync/entities/cve.entity';
import { Target } from '../targets/entities/target.entity';

export interface ReportFilter {
    from?: Date;
    to?: Date;
    ips?: string[];
    page?: number;
    limit?: number;
}

export interface CveReport {
    cve: string;
    description: string;
    cvss_v3_score?: number;
}

export interface PortReport {
    port: number;
    protocol: string;
    version: string;
    cves: CveReport[];
}

export interface IpReport {
    ip: string;
    ports: PortReport[];
    createdAt: string;
}

export interface ReportResponse {
    ips: IpReport[];
    total: number;
    page: number;
    limit: number;
}

@Injectable()
export class ReportsService {
    private readonly logger = new Logger(ReportsService.name);

    constructor(
        @InjectRepository(PortSnapshot)
        private readonly snapshotsRepo: Repository<PortSnapshot>,
        @InjectRepository(Cve)
        private readonly cveRepo: Repository<Cve>,
        private readonly dataSource: DataSource,
    ) {}

    async getCurrentState(filters: ReportFilter = {}): Promise<ReportResponse> {
        const page = filters.page ?? 1;
        const limit = filters.limit ?? 20;

        const query = this.snapshotsRepo
            .createQueryBuilder('ps')
            .innerJoinAndSelect('ps.target', 't')
            .orderBy('ps.created_at', 'DESC');

        if (filters.from) {
            query.andWhere('ps.created_at >= :from', { from: filters.from });
        }
        if (filters.to) {
            query.andWhere('ps.created_at <= :to', { to: filters.to });
        }
        if (filters.ips?.length) {
            query.andWhere('t.ip_address IN (:...ips)', { ips: filters.ips });
        }

        const snapshots = await query.getMany();
        this.logger.log(`Найдено снапшотов для отчёта: ${snapshots.length}`);

        const ipGroups = new Map<string, PortSnapshot[]>();
        for (const snap of snapshots) {
            const ip = snap.target.ip_address;
            if (!ipGroups.has(ip)) ipGroups.set(ip, []);
            ipGroups.get(ip)!.push(snap);
        }

        const allIps = Array.from(ipGroups.keys());
        const total = allIps.length;
        const pagedIps = allIps.slice((page - 1) * limit, page * limit);

        const result: IpReport[] = [];

        for (const ip of pagedIps) {
            const ipSnapshots = ipGroups.get(ip)!;

            const sessionSnapshots = this.getLastSessionSnapshots(ipSnapshots);

            const lastSessionDate = sessionSnapshots.reduce((max, s) =>
                    s.created_at > max ? s.created_at : max,
                sessionSnapshots[0].created_at,
            );

            const portMap = new Map<number, PortSnapshot>();
            for (const snap of sessionSnapshots) {
                if (!portMap.has(snap.port_number)) {
                    portMap.set(snap.port_number, snap);
                }
            }

            const ports: PortReport[] = [];

            for (const snapshot of portMap.values()) {
                const cves = await this.loadCvesForSnapshot(snapshot);

                ports.push({
                    port: snapshot.port_number,
                    protocol: snapshot.protocol,
                    version: snapshot.version_string || 'unknown',
                    cves: cves.map(c => ({
                        cve: c.cve_id,
                        description: c.description,
                        cvss_v3_score: c.cvss_v3_score ?? undefined,
                    })),
                });
            }

            result.push({
                ip,
                ports,
                createdAt: lastSessionDate.toISOString(),
            });
        }

        return { ips: result, total, page, limit };
    }

    private getLastSessionSnapshots(snapshots: PortSnapshot[]): PortSnapshot[] {
        const withTaskId = snapshots.filter(s => s.task_id != null);

        if (withTaskId.length > 0) {
            const maxTaskId = Math.max(...withTaskId.map(s => s.task_id!));
            return withTaskId.filter(s => s.task_id === maxTaskId);
        }

        const lastDate = snapshots.reduce((max, s) =>
                s.created_at > max ? s.created_at : max,
            snapshots[0].created_at,
        );
        const lastTs = lastDate.getTime();
        return snapshots.filter(s => lastTs - s.created_at.getTime() < 300_000);
    }

    private async loadCvesForSnapshot(snapshot: PortSnapshot): Promise<Cve[]> {
        const cves: Cve[] = [];
        const seen = new Set<string>();

        if (snapshot.matched_cve_id) {
            const cve = await this.cveRepo.findOne({
                where: { cve_id: snapshot.matched_cve_id },
            });
            if (cve) {
                cves.push(cve);
                seen.add(cve.cve_id);
            }
        }

        const additional = await this.matchCvesForVersion(snapshot.version_string);
        for (const cve of additional) {
            if (!seen.has(cve.cve_id)) {
                cves.push(cve);
                seen.add(cve.cve_id);
            }
        }

        return cves;
    }

    private async matchCvesForVersion(versionString?: string): Promise<Cve[]> {
        if (!versionString || versionString === 'unknown') return [];
        const tokens = versionString
            .toLowerCase()
            .split(/[\s.\-_/]+/)
            .map(t => t.trim())
            .filter(t => t.length >= 2 && !/^\d+(\.\d+)*$/.test(t))
            .slice(0, 10);

        if (tokens.length === 0) return [];

        const matchThreshold = Math.min(2, tokens.length);

        const tokenConditions = tokens
            .map((_, i) => `LOWER(c.description) LIKE :token${i}`)
            .join(' OR ');

        const tokenParams = tokens.reduce(
            (acc, token, i) => ({ ...acc, [`token${i}`]: `%${token}%` }),
            {},
        );

        try {
            const candidates = await this.cveRepo
                .createQueryBuilder('c')
                .where(tokenConditions, tokenParams)
                .orderBy('c.cvss_v3_score', 'DESC')
                .limit(10)
                .getMany();

            return candidates.filter(cve => {
                const desc = cve.description.toLowerCase();
                return tokens.filter(t => desc.includes(t)).length >= matchThreshold;
            }).slice(0, 5);

        } catch (error: any) {
            this.logger.warn(`Ошибка поиска CVE для "${versionString}": ${error.message}`);
            return [];
        }
    }

    async getStatistics() {
        const [
            totalTargets,
            activeTargets,
            totalSnapshots,
            totalCves,
            recentScans,
        ] = await Promise.all([
            this.dataSource.getRepository(Target).count(),
            this.dataSource.getRepository(Target).count({ where: { is_active: true } }),
            this.dataSource.getRepository(PortSnapshot).count(),
            this.dataSource.getRepository(Cve).count(),
            this.dataSource
                .getRepository(PortSnapshot)
                .createQueryBuilder('ps')
                .select('DATE(ps.created_at)', 'date')
                .addSelect('COUNT(*)', 'count')
                .groupBy('DATE(ps.created_at)')
                .orderBy('date', 'DESC')
                .limit(7)
                .getRawMany(),
        ]);

        return {
            targets: { total: totalTargets, active: activeTargets },
            snapshots: { total: totalSnapshots },
            cves: { total: totalCves },
            recentScans,
        };
    }
}
