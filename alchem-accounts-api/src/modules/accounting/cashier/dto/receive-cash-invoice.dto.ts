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
}