// src/app.module.ts

import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import * as Joi from 'joi';

import { AccountingModule } from './modules/accounting/accounting.module';
import { AuthModule } from './modules/auth/auth.module';
import { HealthModule } from './modules/system/health.module';


@Module({
  imports: [
    // --------------------------------------------------
    // Global Configuration
    // --------------------------------------------------
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env'],
      validationSchema: Joi.object({
        DATABASE_HOST: Joi.string().required(),
        DATABASE_PORT: Joi.number().required(),
        DATABASE_USER: Joi.string().required(),
        DATABASE_PASSWORD: Joi.string().required(),
        DATABASE_NAME: Joi.string().required(),

        USER_DB_HOST: Joi.string().required(),
        USER_DB_PORT: Joi.number().required(),

        INVENTORY_DB_HOST: Joi.string().required(),
        INVENTORY_DB_PORT: Joi.number().required(),

        SALES_DB_HOST: Joi.string().required(),
        SALES_DB_PORT: Joi.number().required(),
        // Add these required lines down below to guarantee bootstrap integrity
        SALES_DB_USER: Joi.string().required(),
        SALES_DB_PASSWORD: Joi.string().allow('').required(),
        SALES_DB_NAME: Joi.string().required(),
      }),
    }),

    // --------------------------------------------------
    // Accounts Database (Default Connection)
    // --------------------------------------------------
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'mysql',

        host: config.get<string>('DATABASE_HOST'),
        port: config.get<number>('DATABASE_PORT'),

        username: config.get<string>('DATABASE_USER'),
        password: config.get<string>('DATABASE_PASSWORD'),
        database: config.get<string>('DATABASE_NAME'),

        autoLoadEntities: true,
        synchronize: false,

        logging:
          config.get<string>('NODE_ENV') === 'development',

        extra: {
          connectionLimit: 20,
          connectTimeout: 10000,
        },
      }),
    }),

    // --------------------------------------------------
    // Users Database
    // --------------------------------------------------
    TypeOrmModule.forRootAsync({
      name: 'users',
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        name: 'users',
        type: 'mysql',

        host: config.get<string>('USER_DB_HOST'),
        port: config.get<number>('USER_DB_PORT'),

        username: config.get<string>('USER_DB_USER'),
        password: config.get<string>('USER_DB_PASSWORD'),
        database: config.get<string>('USER_DB_NAME'),

        autoLoadEntities: true,
        synchronize: false,
      }),
    }),

    // --------------------------------------------------
    // Inventory Database
    // --------------------------------------------------
    TypeOrmModule.forRootAsync({
      name: 'inventory',
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        name: 'inventory',
        type: 'mysql',

        host: config.get<string>('INVENTORY_DB_HOST'),
        port: config.get<number>('INVENTORY_DB_PORT'),

        username: config.get<string>('INVENTORY_DB_USER'),
        password: config.get<string>('INVENTORY_DB_PASSWORD'),
        database: config.get<string>('INVENTORY_DB_NAME'),

        autoLoadEntities: true,
        synchronize: false,
      }),
    }),

    // --------------------------------------------------
    // Sales Database
    // --------------------------------------------------
    TypeOrmModule.forRootAsync({
      name: 'sales',
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        name: 'sales',
        type: 'mysql',

        host: config.get<string>('SALES_DB_HOST'),
        port: config.get<number>('SALES_DB_PORT'),

        username: config.get<string>('SALES_DB_USER'),
        password: config.get<string>('SALES_DB_PASSWORD'),
        database: config.get<string>('SALES_DB_NAME'),

        autoLoadEntities: true,
        synchronize: false,
      }),
    }),

    // --------------------------------------------------
    // Modules
    // --------------------------------------------------
    AuthModule,
    AccountingModule,
    HealthModule,
  ],
})
export class AppModule {}