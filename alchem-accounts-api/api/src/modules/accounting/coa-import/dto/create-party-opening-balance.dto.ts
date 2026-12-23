import { Transform, Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class CreatePartyOpeningBalanceDto {
  @Transform(({ value }) => String(value ?? '').trim())
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  company_key: string;

  @Transform(({ value }) => String(value ?? '').trim().toUpperCase())
  @IsString()
  @IsIn(['CUSTOMER', 'SUPPLIER'])
  party_type: 'CUSTOMER' | 'SUPPLIER';

  @Type(() => Number)
  @IsInt()
  @Min(1)
  party_id: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  fiscal_period_id: number;

  @IsDateString()
  effective_date: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  debit: number;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  credit: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  offset_account_id?: number;
}
