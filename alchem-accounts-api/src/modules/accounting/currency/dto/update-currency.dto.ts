import { IsOptional, IsString, IsBoolean } from 'class-validator';

export class UpdateCurrencyDto {
  @IsOptional()
  @IsString()
  currency_name?: string;

  @IsOptional()
  @IsString()
  currency_code?: string;

  @IsOptional()
  @IsString()
  symbol?: string;

  @IsOptional()
  @IsBoolean()
  active_status?: boolean;
}