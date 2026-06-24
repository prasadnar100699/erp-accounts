// src/main.ts
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { NestExpressApplication } from '@nestjs/platform-express';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // 1. Correct Proxy Configuration for Express
  app.set('trust proxy', 1);

  // CORS
  app.enableCors({
    origin: '*', 
    credentials: true,
  });

  // Global Prefix
  app.setGlobalPrefix(process.env.API_PREFIX || 'api/v1');

  // Global Validation Pipe
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: false, 
      transform: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
      disableErrorMessages: false,
    }),
  );

  // Swagger Setup
  const config = new DocumentBuilder()
    .setTitle('Alchem Accounts API')
    .setDescription('Accounting & Voucher Management System')
    .setVersion('1.0')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
      'JWT',
    )
    .build();

  const document = SwaggerModule.createDocument(app, config);
  
  SwaggerModule.setup('api/docs', app, document, {
    swaggerOptions: {
      persistAuthorization: true,
    },
  });

  const port = process.env.PORT || 8282;
  await app.listen(port);

  console.log(`🚀 Server running on port ${port} in ${process.env.NODE_ENV || 'development'} mode`);
  console.log(`📄 Swagger UI available at http://10.10.50.130:${port}/api/docs`);
}

bootstrap();