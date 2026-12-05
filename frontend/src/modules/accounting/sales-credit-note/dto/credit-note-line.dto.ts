export class CreditNoteLineDto {
  credit_note_detail_id: number;
  product_id: number | null;
  batch_name: string | null;
  quantity: number | null;
  invoice_quantity: number | null;
  available_quantity: number | null;
  price_type: string | null;
  product_rate: string | null;
  discount: string | null;
  tax_percentage: string | null;
  remark: string | null;
  line_total: string;
}