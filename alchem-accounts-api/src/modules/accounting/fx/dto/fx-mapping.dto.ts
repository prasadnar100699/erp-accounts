import { IsIn, IsInt, IsPositive } from 'class-validator';

export class SaveFxMappingDto {
  @IsIn(['AP', 'AR'])
  module: 'AP' | 'AR';

  @IsInt()
  @IsPositive()
  gain_account_id: number;

  @IsInt()
  @IsPositive()
  loss_account_id: number;
}
