import { Type } from 'class-transformer';
import {
  ArrayMinSize, IsArray, IsDateString, IsInt, IsNumber, IsOptional,
  IsPositive, IsString, ValidateNested,
} from 'class-validator';

export class CreateStiGroupItemDto {
  @Type(() => Number) @IsInt() @IsPositive()
  expenseId: number;
  @Type(() => Number) @IsNumber() @IsPositive()
  amount: number;
}
export class CreateStiGroupDto {
  @Type(() => Number) @IsInt() @IsPositive()
  clientId: number;
  @IsOptional() @IsString()
  clientName?: string;
  @IsArray() @ArrayMinSize(2) @ValidateNested({ each: true }) @Type(() => CreateStiGroupItemDto)
  items: CreateStiGroupItemDto[];
}
export class UpdateStiGroupItemDto {
  @Type(() => Number) @IsNumber() @IsPositive()
  amount: number;
}
export class StiGroupJournalLineDto {
  @Type(() => Number) @IsInt() @IsPositive()
  account_id: number;
  @Type(() => Number) @IsNumber()
  debit: number;
  @Type(() => Number) @IsNumber()
  credit: number;
  @IsOptional() @IsString()
  line_narration?: string;
}
export class PostStiGroupJournalDto {
  @IsDateString() voucher_date: string;
  @Type(() => Number) @IsInt() @IsPositive()
  fiscal_period_id: number;
  @IsString() narration: string;
  @IsArray() @ArrayMinSize(2) @ValidateNested({ each: true }) @Type(() => StiGroupJournalLineDto)
  lines: StiGroupJournalLineDto[];
}
