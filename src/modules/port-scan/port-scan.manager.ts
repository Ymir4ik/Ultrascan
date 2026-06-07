import {
    Injectable,
    Logger,
    OnModuleInit,
    OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PortScanTask } from '../scheduler/entities/task.entity';
import { PortScanWorker } from './port-scan.worker';

//Менеджер очереди задач сканирования портов.
@Injectable()
export class PortScanManager implements OnModuleInit, OnModuleDestroy {
    private readonly logger = new Logger(PortScanManager.name);
    private readonly concurrency: number;
    private activeWorkers = 0;
    private pollingInterval?: NodeJS.Timeout;

    constructor(
        private readonly configService: ConfigService,
        @InjectRepository(PortScanTask)
        private readonly tasksRepo: Repository<PortScanTask>,
        private readonly worker: PortScanWorker,
    ) {
        this.concurrency = configService.get<number>('SCAN_CONCURRENCY', 5);
    }

    onModuleInit(): void {
        this.pollingInterval = setInterval(() => {
            this.pollQueue().catch(err =>
                this.logger.error('Необработанная ошибка в pollQueue', err.stack),
            );
        }, 2000);

        this.logger.log(`PortScanManager запущен (параллелизм: ${this.concurrency})`);
    }

    onModuleDestroy(): void {
        if (this.pollingInterval) {
            clearInterval(this.pollingInterval);
            this.logger.log('PortScanManager остановлен');
        }
    }

    private async pollQueue(): Promise<void> {
        if (this.activeWorkers >= this.concurrency) return;

        try {
            const task = await this.tasksRepo.findOne({
                where: { status: 'pending' },
                order: { created_at: 'ASC' },
            });

            if (!task) return;
            const result = await this.tasksRepo.update(
                { id: task.id, status: 'pending' },
                { status: 'active', started_at: new Date() },
            );

            if (result.affected === 0) {
                return;
            }

            task.status = 'active';
            task.started_at = new Date();
            this.activeWorkers++;

            this.runTask(task).finally(() => {
                this.activeWorkers--;
            });

        } catch (error: any) {
            this.logger.error('Ошибка опроса очереди сканирования', error.stack);
        }
    }

    private async runTask(task: PortScanTask): Promise<void> {
        try {
            await this.worker.processTask(task);
        } catch (error: any) {
            //Этот catch — страховка от любых необработанных исключений
            this.logger.error(
                `Необработанная ошибка в задаче сканирования #${task.id}`,
                error.stack,
            );
        }
    }
}
