// src/modules/accounting/fx/dto/daily-rate-item.dto.ts
import { IsString, IsNotEmpty, IsNumber, IsPositive, IsOptional } from 'class-validator';

export class DailyRateItemDto {
  @IsString()
  @IsNotEmpty()
  currency: string;

  /**
   * AP / supplier rate (maps to forex_rate_byr on forex_rate_master).
   * Optional when only AR rate is being updated.
   */
  @IsOptional()
  @IsNumber()
  @IsPositive()
  rate_byr?: number;

  /**
   * AR / client rate (maps to forex_rate_slr on forex_rate_master).
   * Optional when only AP rate is being updated.
   */
  @IsOptional()
  @IsNumber()
  @IsPositive()
  rate_slr?: number;

  /** Invoice FX conversion rate (forex_rate_avg). */
  @IsOptional()
  @IsNumber()
  @IsPositive()
  rate_avg?: number;

  /**
   * Legacy single rate — applied to both BYR and SLR when specific rates are omitted.
   * Kept for backward compatibility with older clients.
   */
  @IsOptional()
  @IsNumber()
  @IsPositive()
  rate?: number;
}
