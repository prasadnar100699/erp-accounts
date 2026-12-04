import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { StiGroupJournalLineDto } from './sti-group-workflow.dto';

export class CreateStiGroupPaymentDto {
  @IsIn(['CASH', 'BANK_TRANSFER', 'CHEQUE'])
  payment_mode: 'CASH' | 'BANK_TRANSFER' | 'CHEQUE';

  @Type(() => Number)
  @IsInt()
  @IsPositive()
  ledger_account_id: number;

  @IsDateString()
  date: string;

  @Type(() => Number)
  @IsInt()
  @IsPositive()
  fiscal_period_id: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  reference_no?: string;

  @IsString()
  @IsNotEmpty()
  narration: string;

  @IsArray()
  @ArrayMinSize(2)
  @ValidateNested({ each: true })
  @Type(() => StiGroupJournalLineDto)
  lines: StiGroupJournalLineDto[];
}
