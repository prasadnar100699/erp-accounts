// src/modules/accounting/cashier/dto/confirm-payment.dto.ts
import {
  IsDateString,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

export class ConfirmPaymentDto {
  @IsDateString({}, { message: 'paymentDate must be a valid date string' })
  paymentDate: string;

  @IsString()
  @IsNotEmpty({ message: 'Receiver name is required' })
  @Matches(/\S/, { message: 'Receiver name is required' })
  @MaxLength(255)
  receiverName: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  narration?: string;

  /** legacy alias of narration */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  remarks?: string;
}