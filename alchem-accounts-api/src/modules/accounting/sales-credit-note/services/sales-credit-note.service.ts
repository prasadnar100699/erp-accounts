import { Injectable, NotFoundException } from '@nestjs/common';
import { CreditNoteRepository } from '../repositories/credit-note.repository';
import { CreditNoteListQueryDto } from '../dto/credit-note-list-query.dto';
import { CreditNoteResponseDto } from '../dto/credit-note-response.dto';
import { CreditNoteDetailResponseDto } from '../dto/credit-note-detail-response.dto';

@Injectable()
export class SalesCreditNoteService {
  constructor(private readonly creditNoteRepository: CreditNoteRepository) {}

  async list(filters: CreditNoteListQueryDto): Promise<CreditNoteResponseDto[]> {
    const rows = await this.creditNoteRepository.findAll(filters);
    return rows.map((r) => this.mapHeader(r));
  }

  async getDetail(id: number): Promise<CreditNoteDetailResponseDto> {
    const header = await this.creditNoteRepository.findById(id);
    if (!header) {
      throw new NotFoundException(`Credit note ${id} not found`);
    }

    const lines = await this.creditNoteRepository.findLinesByCreditNoteId(id);

    return {
      ...this.mapHeader(header),
      lines: lines.map((line) => ({
        credit_note_detail_id: line.creditNoteDetailId,
        product_id: line.productId,
        batch_name: line.batchName,
        quantity: line.quantity,
        invoice_quantity: line.invoiceQuantity,
        available_quantity: line.availableQuantity,
        price_type: line.priceType,
        product_rate: line.productRate,
        discount: line.discount,
        tax_percentage: line.taxPercentage,
        remark: line.remark,
        line_total: this.computeLineTotal(line),
        
      })),
    };
  }

  async listPostedInvoices(params: any) {
    return this.creditNoteRepository.getPostedInvoices(params);
  }

  private computeLineTotal(line: any): string {
    const qty = Number(line.quantity ?? 0);
    const rate = Number(line.productRate ?? 0);
    const discountPct = Number(line.discount ?? 0);
    const taxPct = Number(line.taxPercentage ?? 0);

    const gross = qty * rate;
    const discountAmount = gross * (discountPct / 100);
    const net = gross - discountAmount;
    const total = net + net * (taxPct / 100);

    return total.toFixed(2);
  }

  /** MySQL BIT(1) may be returned by mysql2 as a one-byte Buffer. */
  private isPostedFlag(value: any): boolean {
    if (Buffer.isBuffer(value)) {
      return value.length > 0 && value[0] === 1;
    }
    return value === true || Number(value) === 1;
  }

  private mapHeader(r: any): CreditNoteResponseDto {
    return {
      credit_note_id: r.credit_note_id,
      credit_note_no: r.credit_note_no,
      credit_note_date: r.credit_note_date,
      invoice_date: r.invoice_date,
      sales_invoice_id: r.sales_invoice_id,
      sales_invoice_no: r.sales_invoice_no,
      client_id: r.client_id,
      client_name: r.client_name,
      total_amount: r.total_amount,
      tax_amount: r.tax_amount,
      discount_amount: r.discount_amount,
      final_amount: r.final_amount,
      approval_status: r.approval_status,
      reason: r.reason,
      return_reason: r.return_reason,
      note: r.note,
      other_cust_info: r.other_cust_info,
      warehouse_id: r.warehouse_id,
      company_key: r.company_key,
      obr_status: r.obr_status,
      obr_invoice_no: r.obr_invoice_no,
      accounting_posted: this.isPostedFlag(r.accounting_posted),
      journal_entry_id: r.journal_entry_id ?? null,
      accounting_posted_at: r.accounting_posted_at ?? null,
      source_invoice_posted: this.isPostedFlag(r.source_invoice_posted),
      source_journal_id: r.source_journal_id ?? null,
      source_voucher_number: r.source_voucher_number ?? null,
      accounting_voucher_number: r.accounting_voucher_number ?? null,
      pv_status: r.pv_status ?? null,
      payment_voucher_number: r.payment_voucher_number ?? null,
      payment_journal_entry_id: r.payment_journal_entry_id ?? null,
      pv_paid_at: r.pv_paid_at ?? null,
      payment_mode_category: r.payment_mode_category,
      si_date: r.si_date ?? null,
      si_amount: r.si_amount ?? null,
      si_received: r.si_received ?? null,
      si_payment_status: r.si_payment_status ?? null,
      source_voucher_date: r.source_voucher_date ?? null,
    };
  }
}