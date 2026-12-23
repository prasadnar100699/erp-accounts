// dto/slip-data.dto.ts
export interface SlipData {
    beneficiary_name:string;
    beneficiary_address:string;
    beneficiary_bank:string;
    account_iban:string;
    swift_bic:string;
    amount_figures:string;
    amount_letters:string;
    currency:string;
    sender_name:string;
    sender_address:string;
    sender_account:string;
    motif:string;
    date:string;
    license_no:string;
    bif_account:string;
    invoice_number?:string;
    receipt_no?:string;
}

export interface GenerateSlipResultDto {
  paymentId: number;
  slipPath: string;
  templateUid: string;
  bankCode: string;
  generatedAt: Date;
}
