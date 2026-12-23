import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { BankStatus } from '../enums/bank-status.enum';

export class UpdateBankStatusDto {
  @IsEnum(BankStatus) status!: BankStatus;

  /** Required when moving REJECTED_FROM_BANK -> PENDING (retry). */
  @IsOptional() @IsString() @MaxLength(500) reason?: string;

  @IsOptional() @IsString() @MaxLength(500) remarks?: string;
}