import { Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { Seeder } from './seeder.interface';
import { JsonLoader } from '../utils/json-loader';

export abstract class BaseSeeder implements Seeder {
  abstract readonly name: string;
  abstract readonly order: number;

  protected readonly logger: Logger;

  constructor(protected readonly dataSource: DataSource) {
    this.logger = new Logger(this.constructor.name);
  }

  /**
   * Main seeder implementation.
   * Every seeder must implement this.
   */
  abstract seed(): Promise<void>;

  /**
   * Load JSON configuration.
   */
  protected loadJson<T>(path: string): T {
    return JsonLoader.load<T>(path);
  }

  /**
   * Execute seeder with standard logging.
   */
  async execute(): Promise<void> {
    const start = Date.now();

    this.printHeader();

    try {
      await this.seed();

      const duration = Date.now() - start;

      this.logger.log(
        `✔ ${this.name} completed successfully (${duration} ms)`,
      );

      this.printFooter();
    } catch (error: any) {
      this.logger.error(
        `✖ ${this.name} failed`,
        error?.stack ?? error,
      );

      throw error;
    }
  }

  /**
   * Print standard header.
   */
  protected printHeader(): void {
    this.logger.log('='.repeat(80));
    this.logger.log(`Loading ${this.name}`);
    this.logger.log('='.repeat(80));
  }

  /**
   * Print standard footer.
   */
  protected printFooter(): void {
    this.logger.log('='.repeat(80));
  }

  /**
   * Helper logger.
   */
  protected info(message: string): void {
    this.logger.log(message);
  }

  protected warn(message: string): void {
    this.logger.warn(message);
  }

  protected error(message: string): void {
    this.logger.error(message);
  }

  /**
   * Summary helper.
   */
  protected printSummary(summary: {
    created?: number;
    updated?: number;
    skipped?: number;
    disabled?: number;
  }): void {
    this.logger.log('');

    if (summary.created !== undefined) {
      this.logger.log(`Created  : ${summary.created}`);
    }

    if (summary.updated !== undefined) {
      this.logger.log(`Updated  : ${summary.updated}`);
    }

    if (summary.skipped !== undefined) {
      this.logger.log(`Skipped  : ${summary.skipped}`);
    }

    if (summary.disabled !== undefined) {
      this.logger.log(`Disabled : ${summary.disabled}`);
    }

    this.logger.log('');
  }
}