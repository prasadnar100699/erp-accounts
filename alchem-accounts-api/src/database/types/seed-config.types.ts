export interface SeedMetadata {
  template_name: string;
  version: string;
}

export interface CoaSeedAccount {
  code: string;
  name: string;
  description?: string;

  parent_code?: string;

  account_type: string;
  normal_balance?: string;

  allow_posting?: boolean;
  is_group?: boolean;
  is_locked?: boolean;
  system_account?: boolean;
  is_active?: boolean;

  currency?: string;
  is_default_control?: boolean;
}

export interface MasterCoaSeedConfig extends SeedMetadata {
  accounts: CoaSeedAccount[];
}

export interface PaymentModeSeed {
  sequence?: number;
  name: string;
  code?: string;
  category?: 'CASH' | 'BANK' | 'CHEQUE' | 'WALLET';
  auto_post?: boolean;
  allow_cash_client?: boolean;
  allow_credit_client?: boolean;
  show_in_cashier?: boolean;
  description?: string;
  is_active?: boolean;
}

export interface PaymentModeSeedConfig extends SeedMetadata {
  payment_modes: PaymentModeSeed[];
}

export interface AccountingEventSeed {
  event_code: string;
  event_name: string;
  description?: string;
  is_active?: boolean;
}

export interface AccountingEventsSeedConfig extends SeedMetadata {
  events: AccountingEventSeed[];
}

export interface AccountingEventMappingLineSeed {
  sequence: number;

  entry_type: string;

  account_code?: string;

  source_field?: string;

  fixed_amount?: number;

  amount_modifier?: string;

  is_dynamic?: boolean;

  dynamic_source?: string;

  description?: string;
}

export interface AccountingEventMappingSeed {
  event_code: string;
  lines: AccountingEventMappingLineSeed[];
}

export interface AccountingEventMappingsSeedConfig extends SeedMetadata {
  mappings: AccountingEventMappingSeed[];
}

export interface BankSlipTemplateSeed {
  template_no: number;
  template_uid: string;

  bank_code: string;
  bank_name: string;

  template_name: string;

  slip_module: string;
  slip_class: string;

  is_active?: boolean;
}

export interface BankSlipTemplateSeedConfig extends SeedMetadata {
  templates: BankSlipTemplateSeed[];
}