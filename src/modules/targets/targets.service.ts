import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Target } from './entities/target.entity';
import { ShellUtil } from '@common/utils/shell.util';

@Injectable()
export class TargetsService {
    private readonly logger = new Logger(TargetsService.name);

    constructor(
        @InjectRepository(Target)
        private readonly targetsRepo: Repository<Target>,
    ) {}

    /**
     * Добавляет новые цели для сканирования.
     * IP-адреса проверяются через ping, домены резолвятся в IPv4 через nslookup.
     * Если IP уже есть в таблице, но отключён — включает его обратно.
     */
    async addTargets(resources: string[]): Promise<{
        added: Array<{ input: string; ip: string; status: string }>;
        rejected: Array<{ input: string; reason: string }>;
    }> {
        const result = { added: [] as any[], rejected: [] as any[] };

        for (const input of resources) {
            try {
                const trimmed = input.trim();
                if (!trimmed) continue;

                let ip: string;

                if (ShellUtil.isIpAddress(trimmed)) {
                    // IP-адрес: проверяем доступность через ping
                    const reachable = await ShellUtil.checkHostReachable(trimmed);
                    if (!reachable) {
                        result.rejected.push({
                            input: trimmed,
                            reason: 'Хост недоступен (ping не прошёл)',
                        });
                        continue;
                    }
                    ip = trimmed;
                } else {
                    //Домен: резолвим в IPv4 через nslookup
                    ip = await ShellUtil.resolveDomainToIp(trimmed);
                }

                let target = await this.targetsRepo.findOne({ where: { ip_address: ip } });

                if (target) {
                    if (!target.is_active) {
                        //Если IP уже есть, но отключён — включить его
                        target.is_active = true;
                        target.original_input = trimmed;
                        await this.targetsRepo.save(target);
                        this.logger.log(`Цель повторно активирована: ${ip}`);
                    }
                    result.added.push({ input: trimmed, ip, status: 'already_exists' });
                } else {
                    //Новая цель: сохраняем в таблицу
                    const newTarget = this.targetsRepo.create({
                        ip_address: ip,
                        original_input: trimmed,
                        is_active: true,
                    });
                    await this.targetsRepo.save(newTarget);
                    this.logger.log(`Добавлена новая цель: ${ip} (${trimmed})`);
                    result.added.push({ input: trimmed, ip, status: 'created' });
                }
            } catch (error: any) {
                this.logger.error(`Ошибка обработки "${input}": ${error.message}`);
                result.rejected.push({ input, reason: error.message });
            }
        }

        return result;
    }

    //Включает или отключает участие IP в ежедневном сканировании.

    async toggleStatus(identifier: string, isActive: boolean): Promise<Target> {
        const target = await this.targetsRepo.findOne({
            where: [{ ip_address: identifier }, { original_input: identifier }],
        });

        if (!target) {
            throw new NotFoundException(`Цель "${identifier}" не найдена`);
        }

        target.is_active = isActive;
        target.updated_at = new Date();

        await this.targetsRepo.save(target);
        this.logger.log(
            `Статус цели ${target.ip_address}: ${isActive ? 'включена' : 'отключена'}`,
        );

        return target;
    }

    //Возвращает все активные цели (is_active = true) для передачи в планировщик.
    async getActiveTargets(): Promise<Target[]> {
        return this.targetsRepo.find({
            where: { is_active: true },
            order: { created_at: 'DESC' },
        });
    }

    async getAllTargets(): Promise<Target[]> {
        return this.targetsRepo.find({ order: { created_at: 'DESC' } });
    }

    async deleteTarget(id: number): Promise<void> {
        await this.targetsRepo.delete(id);
        this.logger.log(`Удалена цель ID: ${id}`);
    }
}
