import { IsNotEmpty, IsOptional, IsString, IsNumber, IsArray, IsBoolean } from 'class-validator';

/**
 * DTO aligned with alchem_user_inventory.bank_details
 */
export class CreateCompanyBankDto {
  @IsOptional()
  @IsNumber()
  bank_key?: number;

  /** Set by the service for beneficiary bank accounts. */
  @IsOptional()
  @IsNumber()
  module_key?: number;

  @IsOptional()
  @IsString()
  module_name?: string;

  @IsNotEmpty()
  @IsNumber()
  company_key: number;

  @IsOptional()
  @IsString()
  bank_branch_name?: string;

  @IsOptional()
  @IsString()
  bank_address?: string;

  @IsOptional()
  @IsString()
  account_holder_name?: string;

  @IsOptional()
  @IsString()
  account_number?: string;

  @IsOptional()
  @IsString()
  ifsc_code?: string;

  @IsOptional()
  @IsString()
  swift_code?: string;

  @IsOptional()
  @IsString()
  iban_code?: string;

  /** bank_currency is NOT NULL in the new schema */
  @IsNotEmpty()
  @IsString()
  bank_currency: string;

  @IsOptional()
  @IsBoolean()
  is_primary?: boolean;

  @IsOptional()
  @IsBoolean()
  active_status?: boolean;

  @IsOptional()
  @IsBoolean()
  is_verified_and_approved?: boolean;

  @IsOptional()
  @IsBoolean()
  include_in_invoice?: boolean;

  // --- Accounts-side fields (not stored on bank_details) ---

  @IsOptional()
  @IsNumber()
  ledger_account_id?: number;

  @IsOptional()
  new_ledger?: any;

  @IsOptional()
  @IsArray()
  slip_template_ids?: number[];

  @IsOptional()
  @IsString()
  email?: string;

  @IsOptional()
  @IsString()
  contact?: string;
}
