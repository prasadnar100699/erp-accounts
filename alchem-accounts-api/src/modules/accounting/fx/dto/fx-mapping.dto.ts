// src/modules/accounting/fx/dto/fx-mapping.dto.ts
import { IsIn, IsInt, IsPositive } from 'class-validator';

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
  @IsInt()
  @IsPositive()
  company_key: number;

  @IsIn(['AP', 'AR'])
  module: 'AP' | 'AR';
}