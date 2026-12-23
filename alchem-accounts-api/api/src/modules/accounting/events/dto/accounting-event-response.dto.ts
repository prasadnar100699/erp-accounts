import { AccountingEvent } from '../../entities/accounting-event.entity';
import { AccountingEventMappingLine } from '../../entities/accounting-event-mapping-line.entity';

export class MappingLineResponseDto {
  id: number;
  eventId: number;
  accountId: number | null;
  entryType: 'DEBIT' | 'CREDIT';
  sequence: number;
  sourceField: string | null;
  isDynamic: boolean;
  dynamicSource: string | null;
  description: string | null;
  fixedAmount: string | null;
  amountModifier: string | null;
  account?: {
    id: number;
    code: string;
    name: string;
    accountType?: string;
  } | null;

  static fromEntity(line: AccountingEventMappingLine): MappingLineResponseDto {
    const dto = new MappingLineResponseDto();
    dto.id = line.id;
    dto.eventId = line.eventId;
    dto.accountId = line.accountId;
    dto.entryType = line.entryType;
    dto.sequence = line.sequence;
    dto.sourceField = line.sourceField;
    dto.isDynamic = !!line.isDynamic;
    dto.dynamicSource = line.dynamicSource;
    dto.description = line.description;
    dto.fixedAmount = line.fixedAmount;
    dto.amountModifier = line.amountModifier;
    dto.account = line.chartOfAccount
      ? {
          id: line.chartOfAccount.id,
          code: (line.chartOfAccount as any).code,
          name: (line.chartOfAccount as any).name,
          accountType: (line.chartOfAccount as any).accountType,
        }
      : null;
    return dto;
  }
}

export class AccountingEventResponseDto {
  id: number;
  eventCode: string;
  eventName: string;
  description: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  mappingCount: number;

  static fromEntity(
    event: AccountingEvent & { mappingCount?: number },
  ): AccountingEventResponseDto {
    const dto = new AccountingEventResponseDto();
    dto.id = event.id;
    dto.eventCode = event.eventCode;
    dto.eventName = event.eventName;
    dto.description = event.description;
    dto.isActive = !!event.isActive;
    dto.createdAt = event.createdAt;
    dto.updatedAt = event.updatedAt;
    dto.mappingCount = event.mappingCount ?? event.mappingLines?.length ?? 0;
    return dto;
  }
}

export class AccountingEventDetailResponseDto extends AccountingEventResponseDto {
  mappingLines: MappingLineResponseDto[];

  static fromEntityWithLines(event: AccountingEvent): AccountingEventDetailResponseDto {
    const base = AccountingEventResponseDto.fromEntity(event);
    const dto = Object.assign(new AccountingEventDetailResponseDto(), base);
    const sortedLines = [...(event.mappingLines ?? [])].sort(
      (a, b) => (a.sequence ?? 0) - (b.sequence ?? 0),
    );
    dto.mappingLines = sortedLines.map((line) => MappingLineResponseDto.fromEntity(line));
    return dto;
  }
}
