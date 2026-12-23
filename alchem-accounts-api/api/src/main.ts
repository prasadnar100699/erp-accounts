// src/main.ts

import 'reflect-metadata';

import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Request, Response, NextFunction } from 'express';

import { ensureDatabaseExists } from './database/bootstrap/database-creator';

async function bootstrap() {
  /**
   * FULL bootstrap mode:
   * Create database (if missing) BEFORE NestJS starts.
   */
  await ensureDatabaseExists();

  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
  });

  app.useBodyParser('json', { limit: '2mb' });
  app.useBodyParser('urlencoded', { extended: true, limit: '2mb' });
  app.set('trust proxy', 1);

  // No-cache headers
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader(
      'Cache-Control',
      'no-store, no-cache, must-revalidate, proxy-revalidate',
    );
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.setHeader('Surrogate-Control', 'no-store');
    next();
  });

  app.enableCors({
    origin: '*',
    credentials: true,
  });

  app.setGlobalPrefix(
    process.env.API_PREFIX || 'api/v1',
  );

  // Remove duplicate slashes
  app.use((req: Request, res: Response, next: NextFunction) => {
    const normalizedUrl = req.url.replace(/\/+/g, '/');

    if (normalizedUrl !== req.url) {
      return res.redirect(301, normalizedUrl);
    }

    next();
  });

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

  const config = new DocumentBuilder()
    .setTitle('Alchem Accounts API')
    .setDescription(
      'Accounting & Voucher Management System',
    )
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

  const document = SwaggerModule.createDocument(
    app,
    config,
  );

  SwaggerModule.setup(
    'api/docs',
    app,
    document,
    {
      swaggerOptions: {
        persistAuthorization: true,
      },
    },
  );

  const port = process.env.PORT || 8282;
    const host = process.env.HOST || '0.0.0.0';

  await app.listen(port, host);

  console.log(`🚀 Server running on http://${host}:${port}`);
  console.log(`📄 Swagger: http://${host}:${port}/api/docs`);
}

bootstrap();