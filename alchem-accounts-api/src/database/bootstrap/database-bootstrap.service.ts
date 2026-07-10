// src/database/bootstrap/database-bootstrap.service.ts

import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { InjectDataSource } from '@nestjs/typeorm';

import { SeedManagerService } from '../seeders/seed-manager.service';

type BootstrapMode = 'off' | 'seed' | 'sync' | 'full';

@Injectable()
export class DatabaseBootstrapService
  implements OnApplicationBootstrap
{
  private readonly logger = new Logger(
    DatabaseBootstrapService.name,
  );

  /**
   * Prevent multiple executions.
   */
  private initialized = false;

  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,

    private readonly seedManager: SeedManagerService,
  ) {}

  /**
   * Executes automatically after NestJS starts.
   *
   * Database creation is handled in:
   * database-creator.ts
   *
   * This service ONLY manages:
   *   - Schema synchronization
   *   - JSON seeders
   *
   * It NEVER touches Users / Inventory / Sales databases.
   */
  async onApplicationBootstrap(): Promise<void> {
    const mode = (
      process.env.DB_BOOTSTRAP_MODE ?? 'off'
    ).toLowerCase() as BootstrapMode;

    switch (mode) {
      case 'off':
        this.logger.log(
          'Database bootstrap disabled.',
        );
        return;

      case 'seed':
      case 'sync':
      case 'full':
        await this.initialize(mode);
        return;

      default:
        throw new Error(
          `Invalid DB_BOOTSTRAP_MODE "${mode}". Expected: off | seed | sync | full`,
        );
    }
  }

  /**
   * Bootstrap Flow
   *
   * off
   * ----
   * Nothing
   *
   * seed
   * ----
   * Connect
   * Seed JSON
   *
   * sync
   * ----
   * Connect
   * Synchronize schema
   *
   * full
   * ----
   * Database already created
   * Synchronize schema
   * Seed JSON
   */
  private async initialize(
    mode: Exclude<BootstrapMode, 'off'>,
  ): Promise<void> {
    if (this.initialized) {
      this.logger.log(
        'Database already initialized. Skipping.',
      );
      return;
    }

    this.printHeader(mode);

    try {
      await this.initializeDataSource();

      switch (mode) {
        case 'seed':
          await this.runSeeders();
          break;

        case 'sync':
          await this.synchronizeDatabase();
          break;

        case 'full':
          await this.synchronizeDatabase();
          await this.runSeeders();
          break;
      }

      this.initialized = true;

      this.printSuccess();
    } catch (error) {
      this.logger.error(
        'Database bootstrap failed.',
        error instanceof Error
          ? error.stack
          : String(error),
      );

      throw error;
    }
  }

  /**
   * Ensure datasource is connected.
   */
  private async initializeDataSource(): Promise<void> {
    if (this.dataSource.isInitialized) {
      this.logger.log(
        'Database connection already established.',
      );
      return;
    }

    this.logger.log(
      'Connecting to Accounts database...',
    );

    await this.dataSource.initialize();

    this.logger.log(
      'Accounts database connected.',
    );
  }

  /**
   * Synchronize Accounts schema.
   *
   * IMPORTANT
   * ---------
   * AppModule intentionally has:
   *
   * synchronize: false
   *
   * Therefore synchronization is controlled ONLY here.
   *
   * This datasource is the DEFAULT datasource,
   * which points ONLY to:
   *
   * DATABASE_NAME=test_accounts_db
   *
   * Users / Inventory / Sales are different
   * connections and are NEVER synchronized.
   */
  private async synchronizeDatabase(): Promise<void> {
    this.logger.log(
      'Synchronizing Accounts database schema...',
    );
    // this.logger.log('Registered entities');

    // for (const entity of this.dataSource.entityMetadatas) {
    //   this.logger.log(entity.tableName);
    // }

    await this.dataSource.synchronize(false);

    this.logger.log(
      'Accounts database schema synchronized successfully.',
    );
  }

  /**
   * Run JSON seeders.
   */
  private async runSeeders(): Promise<void> {
    this.logger.log(
      'Running master data seeders...',
    );

    await this.seedManager.seed();

    this.logger.log(
      'Master data seeding completed.',
    );
  }

  /**
   * Banner
   */
  private printHeader(
    mode: Exclude<BootstrapMode, 'off'>,
  ): void {
    this.logger.log('');
    this.logger.log(
      '================================================================',
    );
    this.logger.log(
      '             ALCHEM ACCOUNTS DATABASE BOOTSTRAP',
    );
    this.logger.log(
      '================================================================',
    );
    this.logger.log(
      `Bootstrap Mode : ${mode.toUpperCase()}`,
    );
    this.logger.log(
      `Database       : ${process.env.DATABASE_NAME}`,
    );
    this.logger.log(
      'Owner          : Accounts Service',
    );
    this.logger.log(
      'External DBs   : Users / Inventory / Sales (READ ONLY)',
    );
    this.logger.log(
      '================================================================',
    );
  }

  /**
   * Success Banner
   */
  private printSuccess(): void {
    this.logger.log(
      '================================================================',
    );
    this.logger.log(
      'Database bootstrap completed successfully.',
    );
    this.logger.log(
      'Accounts database is ready.',
    );
    this.logger.log(
      'External databases were NOT modified.',
    );
    this.logger.log(
      'Application is ready.',
    );
    this.logger.log(
      '================================================================',
    );
    this.logger.log('');
  }
}