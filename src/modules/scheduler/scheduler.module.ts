import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PortScanTask, CveSyncTask } from './entities/task.entity';
import { SchedulerService } from './scheduler.service';
import { TargetsModule } from '../targets/targets.module';

@Module({
    imports: [
        TypeOrmModule.forFeature([PortScanTask, CveSyncTask]),
        TargetsModule,
    ],
    providers: [SchedulerService],
    exports: [SchedulerService],
})
export class SchedulerModule {}
