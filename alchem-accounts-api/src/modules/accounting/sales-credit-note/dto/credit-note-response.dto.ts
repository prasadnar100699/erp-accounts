export class CreditNoteResponseDto {
  credit_note_id: number;
  credit_note_no: string | null;
  credit_note_date: string | null;
  invoice_date: string | null;
  sales_invoice_id: number | null;
  sales_invoice_no: string | null;
  client_id: number | null;
  client_name: string | null;
  total_amount: string | null;
  tax_amount: string | null;
  discount_amount: string | null;
  final_amount: string | null;
  approval_status: string | null;
  reason: string | null;
  return_reason: string | null;
  note: string | null;
  other_cust_info: string | null;
  warehouse_id: number | null;
  company_key: number | null;
  obr_status: string | null;
  obr_invoice_no: string | null;
  accounting_posted?: boolean;
  journal_entry_id?: number | null;
  accounting_posted_at?: string | null;

  /** Source sales invoice has a posted accounting voucher */
  source_invoice_posted?: boolean;
  source_voucher_number?: string | null;
  source_journal_id?: number | null;
  accounting_voucher_number?: string | null;
  pv_status?: string | null;
  payment_voucher_number?: string | null;
  payment_journal_entry_id?: number | null;
  pv_paid_at?: string | null;
  payment_mode_category: string | null;
  si_date?: string | null;
  si_amount?: string | null;
  si_received?: string | null;
  si_payment_status?: string | null;
  source_voucher_date?: string | null;
}