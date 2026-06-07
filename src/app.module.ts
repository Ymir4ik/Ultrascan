import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ScheduleModule } from '@nestjs/schedule';
import { HttpModule } from '@nestjs/axios';

import { TargetsModule } from '@modules/targets/targets.module';
import { SchedulerModule } from '@modules/scheduler/scheduler.module';
import { PortScanModule } from '@modules/port-scan/port-scan.module';
import { CveSyncModule } from '@modules/cve-sync/cve-sync.module';
import { ReportsModule } from '@modules/reports/reports.module';

@Module({
    imports: [
        //Глобальная конфигурация из .env
        ConfigModule.forRoot({
            isGlobal: true,
            envFilePath: '.env',
        }),

        //Подключение к PostgreSQL
        TypeOrmModule.forRootAsync({
            imports: [ConfigModule],
            useFactory: (configService: ConfigService) => ({
                type: 'postgres',
                host: configService.get<string>('DB_HOST'),
                port: configService.get<number>('DB_PORT'),
                username: configService.get<string>('DB_USER'),
                password: configService.get<string>('DB_PASS'),
                database: configService.get<string>('DB_NAME'),
                autoLoadEntities: true,
                // ВНИМАНИЕ: в продакшне выставить DB_SYNC=false и использовать миграции
                synchronize: configService.get<boolean>('DB_SYNC', false),
                logging: configService.get<string>('NODE_ENV') === 'development',
            }),
            inject: [ConfigService],
        }),

        //Модуль планировщика (cron-задачи)
        ScheduleModule.forRoot(),

        //HTTP-клиент для запросов к NVD API
        HttpModule.registerAsync({
            imports: [ConfigModule],
            useFactory: () => ({
                timeout: 30000,
                maxRedirects: 5,
            }),
            inject: [ConfigService],
        }),

        //Функциональные модули
        TargetsModule,
        SchedulerModule,
        PortScanModule,
        CveSyncModule,
        ReportsModule,
    ],
})
export class AppModule {}
