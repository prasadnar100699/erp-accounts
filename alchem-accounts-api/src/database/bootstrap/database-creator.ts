// src/database/bootstrap/database-creator.ts

import { Logger } from '@nestjs/common';
import * as mysql from 'mysql2/promise';

const logger = new Logger('DatabaseCreator');

/**
 * Creates the application database automatically if it does not exist.
 *
 * This executes BEFORE NestJS starts and BEFORE TypeORM initializes.
 *
 * Flow:
 *
 * main.ts
 *    ↓
 * ensureDatabaseExists()
 *    ↓
 * NestFactory.create()
 *    ↓
 * TypeORM Connection
 *    ↓
 * Bootstrap / Seed
 */
export async function ensureDatabaseExists(): Promise<void> {
  const mode = (
    process.env.DB_BOOTSTRAP_MODE ?? 'off'
  ).toLowerCase();

  // Database creation is only required in FULL mode.
  if (mode !== 'full') {
    logger.log(
      `Bootstrap mode '${mode}' - skipping database creation.`,
    );
    return;
  }

  const {
    DATABASE_HOST,
    DATABASE_PORT,
    DATABASE_USER,
    DATABASE_PASSWORD,
    DATABASE_NAME,
  } = process.env;

  if (!DATABASE_NAME) {
    throw new Error(
      'DATABASE_NAME is not configured.',
    );
  }

  logger.log('');
  logger.log(
    '======================================================================',
  );
  logger.log('DATABASE CREATION');
  logger.log(
    '======================================================================',
  );
  logger.log(`Host     : ${DATABASE_HOST}`);
  logger.log(`Port     : ${DATABASE_PORT}`);
  logger.log(`Database : ${DATABASE_NAME}`);
  logger.log('');

  let connection: mysql.Connection | undefined;

  try {
    connection = await mysql.createConnection({
      host: DATABASE_HOST,
      port: Number(DATABASE_PORT),
      user: DATABASE_USER,
      password: DATABASE_PASSWORD,
      multipleStatements: true,
    });

    logger.log('Connected to MySQL server.');

    const [rows] = await connection.query<any[]>(
      `
      SELECT SCHEMA_NAME
      FROM INFORMATION_SCHEMA.SCHEMATA
      WHERE SCHEMA_NAME = ?
      `,
      [DATABASE_NAME],
    );

    const exists = rows.length > 0;

    if (exists) {
      logger.log(
        `Database '${DATABASE_NAME}' already exists.`,
      );
    } else {
      logger.log(
        `Creating database '${DATABASE_NAME}'...`,
      );

      await connection.query(
        `
        CREATE DATABASE IF NOT EXISTS \`${DATABASE_NAME}\`
        CHARACTER SET utf8mb4
        COLLATE utf8mb4_unicode_ci
        `,
      );

      logger.log(
        `Database '${DATABASE_NAME}' created successfully.`,
      );
    }

    logger.log(
      'Database verification completed.',
    );
  } catch (error) {
    logger.error(
      'Failed to create database.',
      error instanceof Error
        ? error.stack
        : String(error),
    );

    throw error;
  } finally {
    if (connection) {
      await connection.end();
      logger.log('MySQL connection closed.');
    }

    logger.log(
      '======================================================================',
    );
    logger.log('');
  }
}