import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ChartOfAccount } from '../../entities/coa.entity';
import { AccountingEventAdminRepository } from '../repositories/accounting-event-admin.repository';
import { AccountingEventMappingLineAdminRepository } from '../repositories/accounting-event-mapping-line-admin.repository';
import { CreateAccountingEventDto } from '../dto/create-accounting-event.dto';
import { UpdateAccountingEventDto } from '../dto/update-accounting-event.dto';
import { CreateMappingLineDto } from '../dto/create-mapping-line.dto';
import { UpdateMappingLineDto } from '../dto/update-mapping-line.dto';
import {
  AccountingEventDetailResponseDto,
  AccountingEventResponseDto,
  MappingLineResponseDto,
} from '../dto/accounting-event-response.dto';

@Injectable()
export class AccountingEventsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly eventRepo: AccountingEventAdminRepository,
    private readonly mappingLineRepo: AccountingEventMappingLineAdminRepository,
    // Minimal read-only injection for the existence check below. If your coa
    // module already exposes a CoaService with an equivalent lookup, prefer
    // that instead of reaching into the repository directly here.
    @InjectRepository(ChartOfAccount)
    private readonly coaRepo: Repository<ChartOfAccount>,
  ) {}

  async listEvents(isActive?: boolean): Promise<AccountingEventResponseDto[]> {
    const events = await this.eventRepo.findAllWithMappingCount(isActive);
    return events.map((e) => AccountingEventResponseDto.fromEntity(e));
  }

  async getEventDetail(eventId: number): Promise<AccountingEventDetailResponseDto> {
    const event = await this.eventRepo.findByIdWithMappingLines(eventId);
    if (!event) {
      throw new NotFoundException('Accounting event not found');
    }
    return AccountingEventDetailResponseDto.fromEntityWithLines(event);
  }

  async createEvent(dto: CreateAccountingEventDto): Promise<AccountingEventResponseDto> {
    const existing = await this.eventRepo.findByEventCode(dto.eventCode);
    if (existing) {
      throw new ConflictException(`Event code already exists: ${dto.eventCode}`);
    }

    const event = await this.eventRepo.createEvent({
      eventCode: dto.eventCode,
      eventName: dto.eventName,
      description: dto.description ?? null,
      isActive: dto.isActive === false ? 0 : 1,
    });

    return AccountingEventResponseDto.fromEntity(event);
  }

  async updateEvent(
    eventId: number,
    dto: UpdateAccountingEventDto,
  ): Promise<AccountingEventResponseDto> {
    const event = await this.eventRepo.findById(eventId);
    if (!event) {
      throw new NotFoundException('Accounting event not found');
    }

    if (dto.eventName !== undefined) event.eventName = dto.eventName;
    if (dto.description !== undefined) event.description = dto.description;
    if (dto.isActive !== undefined) event.isActive = dto.isActive ? 1 : 0;

    const saved = await this.eventRepo.saveEvent(event);
    return AccountingEventResponseDto.fromEntity(saved);
  }

  async createMappingLine(
    eventId: number,
    dto: CreateMappingLineDto,
  ): Promise<MappingLineResponseDto> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const event = await this.eventRepo.findById(eventId, queryRunner);
      if (!event) {
        throw new NotFoundException('Accounting event not found');
      }

      if (!dto.isDynamic) {
        const account = await this.coaRepo.findOne({ where: { id: dto.accountId } });
        if (!account) {
          throw new BadRequestException(`Account not found: ${dto.accountId}`);
        }
      }

      const line = await this.mappingLineRepo.createLine(
        {
          eventId,
          accountId: dto.isDynamic ? null : dto.accountId,
          entryType: dto.entryType,
          sequence: dto.sequence,
          sourceField: dto.sourceField ?? null,
          isDynamic: dto.isDynamic ? 1 : 0,
          dynamicSource: dto.isDynamic ? dto.dynamicSource ?? null : null,
          description: dto.description ?? null,
          fixedAmount: dto.fixedAmount ?? null,
          amountModifier: dto.amountModifier ?? null,
        },
        queryRunner,
      );

      await queryRunner.commitTransaction();

      const withAccount = await this.mappingLineRepo.findByIdWithAccount(line.id);
      return MappingLineResponseDto.fromEntity(withAccount!);
    } catch (err) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
    }
  }

  async updateMappingLine(
    lineId: number,
    dto: UpdateMappingLineDto,
  ): Promise<MappingLineResponseDto> {
    const line = await this.mappingLineRepo.findById(lineId);
    if (!line) {
      throw new NotFoundException('Mapping line not found');
    }

    const willBeDynamic = dto.isDynamic ?? !!line.isDynamic;

    if (dto.accountId !== undefined && !willBeDynamic) {
      const account = await this.coaRepo.findOne({ where: { id: dto.accountId } });
      if (!account) {
        throw new BadRequestException(`Account not found: ${dto.accountId}`);
      }
      line.accountId = dto.accountId;
    }

    if (dto.entryType !== undefined) line.entryType = dto.entryType;
    if (dto.sequence !== undefined) line.sequence = dto.sequence;
    if (dto.sourceField !== undefined) line.sourceField = dto.sourceField;
    if (dto.description !== undefined) line.description = dto.description;
    if (dto.fixedAmount !== undefined) line.fixedAmount = dto.fixedAmount;
    if (dto.amountModifier !== undefined) line.amountModifier = dto.amountModifier;

    if (dto.isDynamic !== undefined) {
      line.isDynamic = dto.isDynamic ? 1 : 0;
      if (dto.isDynamic) {
        line.accountId = null;
        line.dynamicSource = dto.dynamicSource ?? line.dynamicSource;
      } else {
        line.dynamicSource = null;
      }
    }

    const saved = await this.mappingLineRepo.saveLine(line);
    const withAccount = await this.mappingLineRepo.findByIdWithAccount(saved.id);
    return MappingLineResponseDto.fromEntity(withAccount!);
  }

  async deleteMappingLine(lineId: number): Promise<void> {
    const line = await this.mappingLineRepo.findById(lineId);
    if (!line) {
      throw new NotFoundException('Mapping line not found');
    }
    await this.mappingLineRepo.deleteLine(lineId);
  }

  // Lightweight account list for the mapping-line "Account" dropdown.
  // No fiscal_period_id / company_key filtering - this is just a picklist,
  // not a balance report.
  async listAccountsForDropdown(isActive?: boolean) {
    const qb = this.coaRepo.createQueryBuilder('account').orderBy('account.code', 'ASC');

    if (isActive !== undefined) {
      // Raw-string where() clauses are sent to SQL as-is - TypeORM only
      // translates camelCase -> snake_case column names for object-style
      // where({ isActive }) calls, not for query-builder strings. Must use
      // the actual DB column name (is_active) here.
      qb.where('account.is_active = :isActive', { isActive });
    }

    const accounts = await qb.getMany();

    return {
      data: accounts.map((a: any) => ({
        id: a.id,
        code: a.code,
        name: a.name,
        description: a.description,
        accountType: a.accountType,
        isGroup: a.isGroup,
        allowPosting: a.allowPosting,
        currency: a.currency,
        isActive: a.isActive,
      })),
    };
  }
}