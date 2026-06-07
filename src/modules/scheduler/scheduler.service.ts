import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { CronJob } from 'cron';
import { PortScanTask, CveSyncTask } from './entities/task.entity';
import { TargetsService } from '../targets/targets.service';

@Injectable()
export class SchedulerService implements OnModuleInit {
    private readonly logger = new Logger(SchedulerService.name);

    constructor(
        @InjectRepository(PortScanTask)
        private readonly portScanTasksRepo: Repository<PortScanTask>,
        @InjectRepository(CveSyncTask)
        private readonly cveSyncTasksRepo: Repository<CveSyncTask>,
        private readonly targetsService: TargetsService,
        private readonly configService: ConfigService,
        private readonly schedulerRegistry: SchedulerRegistry,
    ) {}

    //Регистрирую cron-задачу динамически, чтобы расписание читалось из env.

    onModuleInit() {
        const expression = this.configService.get<string>('CRON_SCHEDULE', '0 20 * * *');

        const job = new CronJob(expression, async () => {
            await this.createDailyTasks();
        });

        this.schedulerRegistry.addCronJob('daily-tasks', job);
        job.start();

        this.logger.log(`Планировщик запущен с расписанием: "${expression}"`);
    }

    /**
     * Создаёт ежедневный пакет задач:
     * —задачи сканирования портов для всех активных IP (batch INSERT)
     * —одну задачу обновления базы CVE
     */

    async createDailyTasks(): Promise<void> {
        this.logger.log('Запуск ежедневного создания задач...');

        try {
            const activeTargets = await this.targetsService.getActiveTargets();
            this.logger.log(`Активных целей: ${activeTargets.length}`);

            //Batch-создание задач сканирования одним save-вызовом
            if (activeTargets.length > 0) {
                const scanTasks = activeTargets.map(target =>
                    this.portScanTasksRepo.create({
                        status: 'pending',
                        ip_id: target.id,
                        metadata: { scheduled_by: 'cron' },
                    }),
                );

                await this.portScanTasksRepo.save(scanTasks);
                this.logger.log(`Создано задач сканирования: ${scanTasks.length}`);
            }

            //Одна задача на обновление CVE
            const cveTask = this.cveSyncTasksRepo.create({
                status: 'pending',
                metadata: { scheduled_by: 'cron' },
            });
            await this.cveSyncTasksRepo.save(cveTask);
            this.logger.log('Создана 1 задача обновления CVE');

        } catch (error: any) {
            this.logger.error('Ошибка создания ежедневных задач', error.stack);
        }
    }

    //Ручной триггер для тестирования — создаёт задачи сканирования немедленно.
    async triggerManualScan(): Promise<{ tasksCreated: number }> {
        const activeTargets = await this.targetsService.getActiveTargets();

        const tasks = activeTargets.map(target =>
            this.portScanTasksRepo.create({
                status: 'pending',
                ip_id: target.id,
                metadata: { scheduled_by: 'manual' },
            }),
        );

        await this.portScanTasksRepo.save(tasks);
        this.logger.log(`Ручной запуск: создано задач ${tasks.length}`);
        return { tasksCreated: tasks.length };
    }

    //Возвращает список задач сканирования с фильтрацией
    async getPortScanTasks(filters?: { status?: string; limit?: number }) {
        const query = this.portScanTasksRepo
            .createQueryBuilder('task')
            .leftJoinAndSelect('task.target', 'target')
            .orderBy('task.created_at', 'DESC');

        if (filters?.status) query.andWhere('task.status = :status', { status: filters.status });
        if (filters?.limit) query.limit(filters.limit);

        return query.getMany();
    }

    //Возвращает список задач CVE-синхронизации с фильтрацией
    async getCveSyncTasks(filters?: { status?: string; limit?: number }) {
        const query = this.cveSyncTasksRepo
            .createQueryBuilder('task')
            .orderBy('task.created_at', 'DESC');

        if (filters?.status) query.andWhere('task.status = :status', { status: filters.status });
        if (filters?.limit) query.limit(filters.limit);

        return query.getMany();
    }
}
