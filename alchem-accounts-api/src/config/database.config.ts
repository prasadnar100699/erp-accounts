// src/config/database.config.ts

import { TypeOrmModuleOptions } from '@nestjs/typeorm';

console.log('TYPEORM_SYNCHRONIZE =', process.env.TYPEORM_SYNCHRONIZE);
console.log('TYPEORM_LOGGING =', process.env.TYPEORM_LOGGING);

const synchronize =
  process.env.TYPEORM_SYNCHRONIZE === 'true';

const logging =
  process.env.TYPEORM_LOGGING === 'true';

console.log('Synchronize =', synchronize);
console.log('Logging =', logging);

export const getAccountsDbConfig = (): TypeOrmModuleOptions => ({
  type: 'mysql',
  dateStrings: ['DATE'],

  host: process.env.DATABASE_HOST,
  port: Number(process.env.DATABASE_PORT),
  username: process.env.DATABASE_USER,
  password: process.env.DATABASE_PASSWORD,
  database: process.env.DATABASE_NAME,

  autoLoadEntities: true,

  synchronize,
  logging,

  extra: {
    connectionLimit: 10,
    connectTimeout: 10000,
  },
});

export const getUserDbConfig = (): TypeOrmModuleOptions => ({
  name: 'users',
  type: 'mysql',
  dateStrings: ['DATE'],

  host: process.env.USER_DB_HOST,
  port: Number(process.env.USER_DB_PORT),
  username: process.env.USER_DB_USER,
  password: process.env.USER_DB_PASSWORD,
  database: process.env.USER_DB_NAME,

  autoLoadEntities: true,

  synchronize,
  logging,

  extra: {
    connectionLimit: 5,
    connectTimeout: 10000,
  },
});

export const getInventoryDbConfig = (): TypeOrmModuleOptions => ({
  name: 'inventory',
  type: 'mysql',
  dateStrings: ['DATE'],

  host: process.env.INVENTORY_DB_HOST,
  port: Number(process.env.INVENTORY_DB_PORT),
  username: process.env.INVENTORY_DB_USER,
  password: process.env.INVENTORY_DB_PASSWORD,
  database: process.env.INVENTORY_DB_NAME,

  autoLoadEntities: true,

  synchronize,
  logging,

  extra: {
    connectionLimit: 5,
    connectTimeout: 10000,
  },
});

export const getSalesDbConfig = (): TypeOrmModuleOptions => ({
  name: 'sales',
  type: 'mysql',
  dateStrings: ['DATE'],

  host: process.env.SALES_DB_HOST,
  port: Number(process.env.SALES_DB_PORT),
  username: process.env.SALES_DB_USER,
  password: process.env.SALES_DB_PASSWORD,
  database: process.env.SALES_DB_NAME,

  autoLoadEntities: true,

  synchronize,
  logging,

  extra: {
    connectionLimit: 5,
    connectTimeout: 10000,
  },
});

export const getHrmsDbConfig = (): TypeOrmModuleOptions => ({
  name: 'hrms',
  type: 'mysql',
  dateStrings: ['DATE'],

  host: process.env.HRMS_DB_HOST,
  port: Number(process.env.HRMS_DB_PORT),
  username: process.env.HRMS_DB_USER,
  password: process.env.HRMS_DB_PASSWORD,
  database: process.env.HRMS_DB_NAME,

  autoLoadEntities: true,

  synchronize,
  logging,

  extra: {
    connectionLimit: 5,
    connectTimeout: 10000,
  },
});
