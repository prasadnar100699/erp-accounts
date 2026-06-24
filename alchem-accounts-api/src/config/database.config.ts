// src/config/database.config.ts
import { TypeOrmModuleOptions } from '@nestjs/typeorm';

export const getAccountsDbConfig = (): TypeOrmModuleOptions => ({
  type: 'mysql',
  host: process.env.DATABASE_HOST,
  port: Number(process.env.DATABASE_PORT),
  username: process.env.DATABASE_USER,
  password: process.env.DATABASE_PASSWORD,
  database: process.env.DATABASE_NAME,

  autoLoadEntities: true,
  synchronize: false,

  extra: {
    connectionLimit: 10,
    connectTimeout: 10000,
  },

  logging: process.env.NODE_ENV === 'development',
});

export const getUserDbConfig = (): TypeOrmModuleOptions => ({
  name: 'users',
  type: 'mysql',
  host: process.env.USER_DB_HOST,
  port: Number(process.env.USER_DB_PORT),
  username: process.env.USER_DB_USER,
  password: process.env.USER_DB_PASSWORD,
  database: process.env.USER_DB_NAME,

  autoLoadEntities: true,

  synchronize: false,
});

export const getInventoryDbConfig = (): TypeOrmModuleOptions => ({
  name: 'inventory',
  type: 'mysql',
  host: process.env.INVENTORY_DB_HOST,
  port: Number(process.env.INVENTORY_DB_PORT),
  username: process.env.INVENTORY_DB_USER,
  password: process.env.INVENTORY_DB_PASSWORD,
  database: process.env.INVENTORY_DB_NAME,
  autoLoadEntities: true,
  synchronize: false,
});

export const getSalesDbConfig = (): TypeOrmModuleOptions => ({
  name: 'sales',
  type: 'mysql',
  host: process.env.SALES_DB_HOST,
  port: Number(process.env.SALES_DB_PORT),
  username: process.env.SALES_DB_USER,
  password: process.env.SALES_DB_PASSWORD,
  database: process.env.SALES_DB_NAME,
  autoLoadEntities: true,
  synchronize: false,
});

console.log('USER_DB_HOST', process.env.USER_DB_HOST);
console.log('USER_DB_PORT', process.env.USER_DB_PORT);
console.log('USER_DB_NAME', process.env.USER_DB_NAME);

console.log('INVENTORY_DB_HOST', process.env.INVENTORY_DB_HOST);
console.log('INVENTORY_DB_PORT', process.env.INVENTORY_DB_PORT);

console.log('SALES_DB_HOST', process.env.SALES_DB_HOST);
console.log('SALES_DB_PORT', process.env.SALES_DB_PORT);