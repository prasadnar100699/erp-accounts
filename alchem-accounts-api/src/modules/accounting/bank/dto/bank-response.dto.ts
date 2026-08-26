export class BankResponseDto {
  bank_details_key?: number;
  bank_key?: number;
  bank_name?: string;
  account_number?: string;
  swift_code?: string;
  bank_currency?: string;
  readyForPayment?: boolean;
  missingLedger?: boolean;
}
