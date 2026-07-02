import { IsNotEmpty, IsOptional, IsString, IsNumber, IsArray } from 'class-validator';

export class CreateCompanyBankDto {
  @IsOptional()
  @IsNumber()
  bank_key?: number;

  @IsNotEmpty()
  @IsString()
  bank_name: string;

  @IsNotEmpty()
  @IsString()
  bank_br_name: string;

  @IsNotEmpty()
  @IsString()
  account_no: string;

  @IsOptional()
  @IsString()
  address?: string;

  @IsOptional()
  @IsString()
  ifsc?: string;

  @IsOptional()
  @IsString()
  swift_code?: string;

  @IsOptional()
  @IsString()
  ad_code?: string;

  @IsOptional()
  @IsString()
  bsr_code?: string;

  @IsOptional()
  @IsString()
  iban_code?: string;

  @IsNotEmpty()
  @IsString()
  account_holder_name: string;

  @IsOptional()
  @IsNumber()
  currency_key?: number;

  @IsOptional()
  @IsNumber()
  ledger_account_id?: number;

  @IsOptional()
  new_ledger?: any;

  @IsOptional()
  @IsArray()
  slip_template_ids?: number[];
}
