// src/modules/accounting/ar/dto/confirm-receipt.dto.ts
import { IsOptional, IsString } from 'class-validator';

export class ConfirmReceiptDto {
  @IsOptional()
  @IsString()
  remarks?: string;

  @IsOptional()
  @IsString()
  ip_address?: string;
}