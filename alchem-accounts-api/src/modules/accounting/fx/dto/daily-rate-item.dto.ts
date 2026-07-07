// src/modules/accounting/fx/dto/daily-rate-item.dto.ts
import { IsString, IsNotEmpty, IsNumber, IsPositive } from 'class-validator';

export class DailyRateItemDto {
  @IsString()
  @IsNotEmpty()
  currency: string;

  @IsNumber()
  @IsPositive()
  rate: number;
}