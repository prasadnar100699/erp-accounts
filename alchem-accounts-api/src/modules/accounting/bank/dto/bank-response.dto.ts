export class BankResponseDto {
  company_bank_details_key?: number;
  bank_key?: number;
  bank_name?: string;
  account_no?: string;
  swift_code?: string;
  bank_currency?: string;
  readyForPayment?: boolean;
  missingLedger?: boolean;
}
