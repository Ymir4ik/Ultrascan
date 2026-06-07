import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PortScanTask } from '../scheduler/entities/task.entity';
import { Target } from '../targets/entities/target.entity';
import { PortSnapshot } from './entities/snapshot.entity';
import { Cve } from '../cve-sync/entities/cve.entity';
import { PortScanWorker } from './port-scan.worker';
import { PortScanManager } from './port-scan.manager';

@Module({
    imports: [
        TypeOrmModule.forFeature([
            PortScanTask,
            Target,
            PortSnapshot,
            Cve,
        ]),
    ],
    providers: [PortScanWorker, PortScanManager],
    exports: [PortScanManager],
})
export class PortScanModule {}
