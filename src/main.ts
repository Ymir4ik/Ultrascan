import { NestFactory } from '@nestjs/core';
import { Logger, ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';
import { ConfigService } from '@nestjs/config';

async function bootstrap() {
    const app = await NestFactory.create(AppModule);
    const configService = app.get(ConfigService);
    const logger = new Logger('Bootstrap');

    //Глобальная валидация DTO
    app.useGlobalPipes(
        new ValidationPipe({
            whitelist: true,
            forbidNonWhitelisted: true,
            transform: true,
        }),
    );

    app.enableCors();

    const port = configService.get<number>('PORT', 3000);
    await app.listen(port);

    logger.log(`Приложение запущено на порту ${port}`);
    logger.log(`Среда: ${configService.get('NODE_ENV', 'production')}`);
}

bootstrap();
