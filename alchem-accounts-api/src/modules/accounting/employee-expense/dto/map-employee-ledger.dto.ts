import { IsInt, IsPositive } from 'class-validator';

export class MapEmployeeLedgerDto {
  @IsInt() @IsPositive() employee_key: number;
  @IsInt() @IsPositive() coa_account_id: number;
}