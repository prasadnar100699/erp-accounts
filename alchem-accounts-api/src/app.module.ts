// src/app.module.ts

import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import * as Joi from 'joi';

import { AccountingModule } from './modules/accounting/accounting.module';
import { AuthModule } from './modules/auth/auth.module';
import { HealthModule } from './modules/system/health.module';
import { DatabaseBootstrapModule } from './database/database-bootstrap.module';
import { HttpModule } from './infrastructure/http/http.module';
import { AddApPaymentRejectionDetails20261112145000 } from './database/migrations/20261112145000-AddApPaymentRejectionDetails';
import { AddCashTransactionDirection20261112173000 } from './database/migrations/20261112173000-AddCashTransactionDirection';
import { NormalizeCashTransactionUserFields20261112175000 } from './database/migrations/20261112175000-NormalizeCashTransactionUserFields';

@Module({
  imports: [
    // -------------------------------------------------------------------------
    // Global Configuration
    // -------------------------------------------------------------------------
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',

      validationSchema: Joi.object({
        // ---------------------------------------------------------------------
        // Application
        // ---------------------------------------------------------------------
        NODE_ENV: Joi.string()
          .valid('development', 'production', 'test')
          .default('development'),

        APP_NAME: Joi.string().required(),
        APP_VERSION: Joi.string().required(),
        APP_TIMEZONE: Joi.string().trim().min(1).optional(),
        CASHIER_TIMEZONE: Joi.string().trim().min(1).optional(),

        PORT: Joi.number().required(),
        API_PREFIX: Joi.string().required(),

        // Optional Java/Tomcat document service integration (required when SWIFT uploads are enabled).
        JAVA_DOCUMENT_API_BASE_URL: Joi.string().uri().optional(),
        JAVA_DOCUMENT_UPLOAD_URL: Joi.string().uri().optional(),
        JAVA_DOCUMENT_API_TOKEN: Joi.string().allow('').optional(),
        // Accept auth modes retained in existing deployments. AP SWIFT requests
        // forward the incoming Accounts Authorization header directly.
        JAVA_DOCUMENT_API_AUTH_MODE: Joi.string()
          .valid(
            'public-upload',
            'forward-user',
            'service-bearer',
            'forward-user-with-service-fallback',
            'api-key',
            'none',
          )
          .default('public-upload'),
        JAVA_DOCUMENT_API_TIMEOUT_MS: Joi.number().integer().min(1000).default(30000),

        // ---------------------------------------------------------------------
        // TypeORM
        // ---------------------------------------------------------------------
        TYPEORM_SYNCHRONIZE: Joi.boolean().required(),
        TYPEORM_LOGGING: Joi.boolean().required(),

        // ---------------------------------------------------------------------
        // Bootstrap
        // ---------------------------------------------------------------------
        DB_BOOTSTRAP_MODE: Joi.string()
          .valid('off', 'seed', 'sync', 'full')
          .default('off'),

        // ---------------------------------------------------------------------
        // Accounts DB
        // ---------------------------------------------------------------------
        DATABASE_HOST: Joi.string().required(),
        DATABASE_PORT: Joi.number().required(),
        DATABASE_USER: Joi.string().required(),
        DATABASE_PASSWORD: Joi.string().allow('').required(),
        DATABASE_NAME: Joi.string().required(),

        // ---------------------------------------------------------------------
        // Users DB
        // ---------------------------------------------------------------------
        USER_DB_HOST: Joi.string().required(),
        USER_DB_PORT: Joi.number().required(),
        USER_DB_USER: Joi.string().required(),
        USER_DB_PASSWORD: Joi.string().allow('').required(),
        USER_DB_NAME: Joi.string().required(),

        // ---------------------------------------------------------------------
        // Inventory DB
        // ---------------------------------------------------------------------
        INVENTORY_DB_HOST: Joi.string().required(),
        INVENTORY_DB_PORT: Joi.number().required(),
        INVENTORY_DB_USER: Joi.string().required(),
        INVENTORY_DB_PASSWORD: Joi.string().allow('').required(),
        INVENTORY_DB_NAME: Joi.string().required(),

        // ---------------------------------------------------------------------
        // Sales DB
        // ---------------------------------------------------------------------
        SALES_DB_HOST: Joi.string().required(),
        SALES_DB_PORT: Joi.number().required(),
        SALES_DB_USER: Joi.string().required(),
        SALES_DB_PASSWORD: Joi.string().allow('').required(),
        SALES_DB_NAME: Joi.string().required(),


        // ---------------------------------------------------------------------
        // HRMS DB
        // ---------------------------------------------------------------------
        HRMS_DB_HOST: Joi.string().required(),
        HRMS_DB_PORT: Joi.number().required(),
        HRMS_DB_USER: Joi.string().required(),
        HRMS_DB_PASSWORD: Joi.string().allow('').required(),
        HRMS_DB_NAME: Joi.string().required(),

      }),
    }),

    // -------------------------------------------------------------------------
    // ACCOUNTS DATABASE
    // THIS SERVICE OWNS THIS DATABASE
    //
    // IMPORTANT:
    // synchronize is ALWAYS FALSE.
    // DatabaseBootstrapService performs synchronization only for
    // DB_BOOTSTRAP_MODE = sync/full.
    // -------------------------------------------------------------------------
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'mysql',
        // Keep JavaScript Date <-> MySQL DATETIME conversion aligned with IST.
        // MySQL server/session timezone is also configured as Asia/Kolkata.
        timezone: '+05:30',
        dateStrings: ['DATE'],

        host: config.get<string>('DATABASE_HOST'),
        port: Number(config.get<number>('DATABASE_PORT')),

        username: config.get<string>('DATABASE_USER'),
        password: config.get<string>('DATABASE_PASSWORD'),
        database: config.get<string>('DATABASE_NAME'),

        autoLoadEntities: true,

        synchronize: false,
        migrationsRun: false,
        migrations: [
          AddApPaymentRejectionDetails20261112145000,
          AddCashTransactionDirection20261112173000,
          NormalizeCashTransactionUserFields20261112175000,
        ],
        dropSchema: false,

        logging:
          config.get<string>('TYPEORM_LOGGING') === 'true',

        extra: {
          connectionLimit: 20,
          connectTimeout: 10000,
        },
      }),
    }),

    // -------------------------------------------------------------------------
    // USERS DATABASE
    // READ ONLY
    // NEVER MODIFY SCHEMA
    // -------------------------------------------------------------------------
    TypeOrmModule.forRootAsync({
      name: 'users',
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        name: 'users',

        type: 'mysql',
        // Keep JavaScript Date <-> MySQL DATETIME conversion aligned with IST.
        // MySQL server/session timezone is also configured as Asia/Kolkata.
        timezone: '+05:30',
        dateStrings: ['DATE'],

        host: config.get<string>('USER_DB_HOST'),
        port: Number(config.get<number>('USER_DB_PORT')),

        username: config.get<string>('USER_DB_USER'),
        password: config.get<string>('USER_DB_PASSWORD'),
        database: config.get<string>('USER_DB_NAME'),

        autoLoadEntities: true,

        synchronize: false,
        migrationsRun: false,
        dropSchema: false,

        logging: false,

        extra: {
          connectionLimit: 5,
          connectTimeout: 10000,
        },
      }),
    }),

    // -------------------------------------------------------------------------
    // INVENTORY DATABASE
    // READ ONLY
    // NEVER MODIFY SCHEMA
    // -------------------------------------------------------------------------
    TypeOrmModule.forRootAsync({
      name: 'inventory',
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        name: 'inventory',

        type: 'mysql',
        // Keep JavaScript Date <-> MySQL DATETIME conversion aligned with IST.
        // MySQL server/session timezone is also configured as Asia/Kolkata.
        timezone: '+05:30',
        dateStrings: ['DATE'],

        host: config.get<string>('INVENTORY_DB_HOST'),
        port: Number(config.get<number>('INVENTORY_DB_PORT')),

        username: config.get<string>('INVENTORY_DB_USER'),
        password: config.get<string>('INVENTORY_DB_PASSWORD'),
        database: config.get<string>('INVENTORY_DB_NAME'),

        autoLoadEntities: true,

        synchronize: false,
        migrationsRun: false,
        dropSchema: false,

        logging: false,

        extra: {
          connectionLimit: 5,
          connectTimeout: 10000,
        },
      }),
    }),

    // -------------------------------------------------------------------------
    // SALES DATABASE
    // READ ONLY
    // NEVER MODIFY SCHEMA
    // -------------------------------------------------------------------------
    TypeOrmModule.forRootAsync({
      name: 'sales',
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        name: 'sales',

        type: 'mysql',
        // Keep JavaScript Date <-> MySQL DATETIME conversion aligned with IST.
        // MySQL server/session timezone is also configured as Asia/Kolkata.
        timezone: '+05:30',
        dateStrings: ['DATE'],

        host: config.get<string>('SALES_DB_HOST'),
        port: Number(config.get<number>('SALES_DB_PORT')),

        username: config.get<string>('SALES_DB_USER'),
        password: config.get<string>('SALES_DB_PASSWORD'),
        database: config.get<string>('SALES_DB_NAME'),

        autoLoadEntities: true,

        synchronize: false,
        migrationsRun: false,
        dropSchema: false,

        logging: false,

        extra: {
          connectionLimit: 5,
          connectTimeout: 10000,
        },
      }),
    }),


    // -------------------------------------------------------------------------
    // HRMS DATABASE
    // READ ONLY (for salary sync)
    // NEVER MODIFY SCHEMA
    // -------------------------------------------------------------------------
    TypeOrmModule.forRootAsync({
      name: 'hrms',
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        name: 'hrms',

        type: 'mysql',
        // Keep JavaScript Date <-> MySQL DATETIME conversion aligned with IST.
        // MySQL server/session timezone is also configured as Asia/Kolkata.
        timezone: '+05:30',
        dateStrings: ['DATE'],

        host: config.get<string>('HRMS_DB_HOST'),
        port: Number(config.get<number>('HRMS_DB_PORT')),

        username: config.get<string>('HRMS_DB_USER'),
        password: config.get<string>('HRMS_DB_PASSWORD'),
        database: config.get<string>('HRMS_DB_NAME'),

        autoLoadEntities: true,

        synchronize: false,
        migrationsRun: false,
        dropSchema: false,

        logging: false,

        extra: {
          connectionLimit: 5,
          connectTimeout: 10000,
        },
      }),
    }),

    // -------------------------------------------------------------------------
    // Modules
    // -------------------------------------------------------------------------
    AuthModule,
    AccountingModule,
    HealthModule,
    DatabaseBootstrapModule,
    HttpModule,
  ],
})
export class AppModule {}