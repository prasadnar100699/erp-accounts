// src/modules/accounting/ar/dto/create-receipt.dto.ts
import { IsNotEmpty, IsNumber, IsString, IsOptional, IsEnum, IsDateString, IsArray } from 'class-validator';
import { ReceiptMode } from '../../entities/ar-receipt.entity';

export class CreateReceiptDto {
  @IsNotEmpty()
  @IsNumber()
  client_id: number;

  @IsNotEmpty()
  @IsDateString()
  receipt_date: string;

  @IsNotEmpty()
  @IsNumber()
  receipt_amount: number;

  @IsNotEmpty()
  @IsEnum(ReceiptMode)
  receipt_mode: ReceiptMode;

  @IsOptional()
  @IsString()
  bank_reference?: string;

  @IsOptional()
  @IsNumber()
  bank_id?: number;

  @IsOptional()
  @IsString()
  bank_name?: string;

  @IsOptional()
  @IsString()
  transaction_id?: string;

  @IsOptional()
  @IsString()
  upi_id?: string;

  @IsOptional()
  @IsString()
  cheque_number?: string;

  @IsOptional()
  @IsDateString()
  cheque_date?: string;

  @IsOptional()
  @IsString()
  dd_number?: string;

  @IsOptional()
  @IsDateString()
  dd_issue_date?: string;

  @IsOptional()
  @IsString()
  remarks?: string;

  @IsOptional()
  @IsString()
  created_by?: string;

  @IsOptional()
  @IsArray()
  @IsNumber({}, { each: true })
  invoice_ids?: number[];

  @IsOptional()
  @IsString()
  payment_type?: string; // AGAINST_INVOICE, ON_ACCOUNT, ADVANCE

  @IsOptional()
  @IsString()
  company_key?: string = 'ABC';
}