// src/modules/accounting/cashier/dto/confirm-payment.dto.ts
import { IsDateString, IsOptional, IsString, MaxLength } from 'class-validator';

export class ConfirmPaymentDto {
  @IsDateString({}, { message: 'paymentDate must be a valid date string' })
  paymentDate: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  remarks?: string;
}