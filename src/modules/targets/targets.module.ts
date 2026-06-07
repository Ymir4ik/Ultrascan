import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Target } from './entities/target.entity';
import { TargetsService } from './targets.service';
import { TargetsController } from './targets.controller';

@Module({
    imports: [TypeOrmModule.forFeature([Target])],
    controllers: [TargetsController],
    providers: [TargetsService],
    exports: [TargetsService],
})
export class TargetsModule {}
