// src/modules/accounting/posting/repositories/accounting-event.repository.ts
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, QueryRunner } from 'typeorm';
import { AccountingEvent } from '../../entities/accounting-event.entity';

@Injectable()
export class AccountingEventRepository {
  constructor(
    @InjectRepository(AccountingEvent)
    private readonly repository: Repository<AccountingEvent>,
  ) {}

  /**
   * Retrieves an active accounting event by its unique code.
   * Automatically isolates database filtering logic from business services.
   * Throws a NotFoundException if no matching active event is found.
   */
  async findByEventCode(eventCode: string): Promise<AccountingEvent> {
    const event = await this.repository.findOne({
      where: {
        eventCode,
        isActive: 1,
      },
    });

    if (!event) {
      throw new NotFoundException(`Active accounting event with code '${eventCode}' was not found.`);
    }

    return event;
  }

  /**
   * Fast existence check for an active accounting event using a count query.
   * Optimizes performance by omitting unnecessary data fields from memory.
   */
  async exists(eventCode: string): Promise<boolean> {
    const count = await this.repository.count({
      where: {
        eventCode,
        isActive: 1,
      },
    });

    return count > 0;
  }

  /**
   * Returns all active accounting events in the system.
   * Data is strictly ordered alphabetically by the event code for consistency.
   */
  async getAllActive(): Promise<AccountingEvent[]> {
    return this.repository.find({
      where: {
        isActive: 1,
      },
      order: {
        eventCode: 'ASC',
      },
    });
  }
}