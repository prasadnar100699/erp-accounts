import { Type } from 'class-transformer';
import {
  IsDateString,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsInt,
  Min,
  MaxLength,
  Matches,
} from 'class-validator';

export class ReceiveCashInvoiceDto {
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  receiptDate: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  receivedFrom: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  paymentModeId: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  narration?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  bankId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  ledgerAccountId?: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  referenceNo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  bankName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  chequeNo?: string;

  @IsOptional()
  @IsDateString()
  chequeDate?: string;
}