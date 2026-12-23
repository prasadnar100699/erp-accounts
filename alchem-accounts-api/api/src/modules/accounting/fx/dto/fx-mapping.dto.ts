// src/modules/accounting/fx/dto/fx-mapping.dto.ts
import { IsIn, IsInt, IsPositive } from 'class-validator';
import { Type } from 'class-transformer';

export class SaveFxMappingDto {
  @IsInt()
  @IsPositive()
  company_key: number;

  @IsIn(['AP', 'AR'])
  module: 'AP' | 'AR';

  @IsInt()
  @IsPositive()
  gain_account_id: number;

  @IsInt()
  @IsPositive()
  loss_account_id: number;
}

export class GetFxMappingQueryDto {
  // Query params arrive as strings, so convert before @IsInt runs.
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  company_key: number;

  @IsIn(['AP', 'AR'])
  module: 'AP' | 'AR';
}