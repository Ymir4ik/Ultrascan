import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PortSnapshot } from '../port-scan/entities/snapshot.entity';
import { Cve } from '../cve-sync/entities/cve.entity';
import { Target } from '../targets/entities/target.entity';
import { ReportsService } from './reports.service';
import { ReportsController } from './reports.controller';

@Module({
    imports: [TypeOrmModule.forFeature([PortSnapshot, Cve, Target])],
    controllers: [ReportsController],
    providers: [ReportsService],
})
export class ReportsModule {}
