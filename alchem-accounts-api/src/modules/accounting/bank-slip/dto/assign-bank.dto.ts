// dto/assign-bank.dto.ts
import { IsNotEmpty, IsInt } from 'class-validator';

export class AssignBankDto {
  @IsNotEmpty()
  @IsInt()
  bank_id: number;
}