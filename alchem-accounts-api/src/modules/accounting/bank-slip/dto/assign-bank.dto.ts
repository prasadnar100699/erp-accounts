// dto/assign-bank.dto.ts
import { IsOptional, IsInt } from 'class-validator';

export class AssignBankDto {
  @IsOptional()
  @IsInt()
  bank_id?: number | null;
}