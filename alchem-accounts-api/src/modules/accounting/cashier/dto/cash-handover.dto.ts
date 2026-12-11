// src/modules/accounting/cashier/dto/cash-handover.dto.ts
import { Type } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_NOTES = 1_000_000;

export class CashHandoverContextQueryDto {
  @Type(() => Number) @IsInt() @Min(1)
  companyKey: number;

  @IsOptional() @Matches(DATE_RE)
  date?: string;
}

export class CashHandoverListQueryDto {
  @Type(() => Number) @IsInt() @Min(1)
  companyKey: number;

  @IsOptional() @Matches(DATE_RE)
  fromDate?: string;

  @IsOptional() @Matches(DATE_RE)
  toDate?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page?: number;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100)
  limit?: number;
}

export class CreateCashHandoverDto {
  @Type(() => Number) @IsInt() @Min(1)
  companyKey: number;

  @Matches(DATE_RE)
  handoverDate: string;

  @IsString() @IsNotEmpty() @MaxLength(150)
  handedOverToName: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  handedOverToKey?: number;

  @Type(() => Number) @IsInt() @Min(0) @Max(MAX_NOTES)
  qty100: number;

  @Type(() => Number) @IsInt() @Min(0) @Max(MAX_NOTES)
  qty500: number;

  @Type(() => Number) @IsInt() @Min(0) @Max(MAX_NOTES)
  qty1000: number;

  @Type(() => Number) @IsInt() @Min(0) @Max(MAX_NOTES)
  qty2000: number;

  @Type(() => Number) @IsInt() @Min(0) @Max(MAX_NOTES)
  qty5000: number;

  @Type(() => Number) @IsInt() @Min(0) @Max(MAX_NOTES)
  qty10000: number;

  /**
   * Initial cash balance only, accepted by the service before the company's
   * first submitted handover. It is ignored once a previous handover exists.
   */
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0)
  openingCash?: number;

  @IsOptional() @IsString() @MaxLength(500)
  remarks?: string;

  // closingBalance is deliberately not accepted from the client.
}

export class CancelCashHandoverDto {
  @IsString() @IsNotEmpty() @MaxLength(300)
  reason: string;
}
