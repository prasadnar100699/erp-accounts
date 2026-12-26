import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

/** Read-only transaction sources for the supplier statement. */
@Injectable()
export class SupplierLedgerRepository {
  constructor(
    @InjectDataSource('inventory') private readonly inventoryDs: DataSource,
    @InjectDataSource() private readonly accountsDs: DataSource,
  ) {}

  async getSupplier(supplierKey: number) {
    const rows = await this.inventoryDs.query(
      `SELECT supplier_key, supplier_name, supplier_category, supplier_currency
         FROM supplier_master
        WHERE supplier_key = ? AND (is_delete = 0 OR is_delete IS NULL)
        LIMIT 1`, [supplierKey],
    );
    return rows[0] ?? null;
  }

  async getInvoices(supplierKey: number, companyKey?: number) {
    const params: any[] = [supplierKey];
    const companySql = companyKey ? ' AND pw.company_key = ?' : '';
    if (companyKey) params.push(companyKey);
    return this.inventoryDs.query(
      `SELECT pw.payment_waiting_id, pw.invoice_number, pw.invoice_date,
              pw.supplier_key, pw.company_key, pw.total_amount, pw.amount_need_to_pay,
              pw.partial_paid_amount, pw.currency_key, pw.status AS approval_status,
              pw.payment_status, pw.remark, pw.category, pw.against_type,
              pw.department_key, pw.bank_reference_no, pw.payment_date,
              pw.sent_to_bank_date, pw.send_for_approval, pw.can_hold,
              spi.sup_prof_inv_no AS proforma_invoice_number,
              sm.supplier_name, sm.supplier_currency
         FROM payment_waiting_list pw
         INNER JOIN supplier_master sm ON sm.supplier_key = pw.supplier_key
         LEFT JOIN commercial_invoice ci
           ON ci.invoice_number = pw.invoice_number
          AND ci.supplier_key = pw.supplier_key
          AND ci.company_key = pw.company_key
         LEFT JOIN sup_prof_inv spi ON spi.sup_prof_inv_key = ci.sup_prof_inv_key
        WHERE pw.supplier_key = ?
          AND (pw.deleted = b'0' OR pw.deleted IS NULL)
          AND (sm.is_delete = 0 OR sm.is_delete IS NULL) ${companySql}
        ORDER BY pw.invoice_date ASC, pw.payment_waiting_id ASC`, params,
    );
  }

  async getPayments(supplierKey: number, companyKey?: number) {
    const params: any[] = [supplierKey];
    const companySql = companyKey ? ' AND company_key = ?' : '';
    if (companyKey) params.push(companyKey);
    return this.accountsDs.query(
      `SELECT id, supplier_key, invoice_number, source_payment_waiting_id,
              created_at, updated_at, invoice_date, amount_need_to_pay,
              total_amount, partial_paid_amount, payment_mode, payment_status,
              currency, payment_fx_rate, local_currency, local_amount,
              bank_name, bank_id, bank_reference, cheque_number, dd_number,
              upi_transaction_id, receipt_no, remark, confirmed_at,
              created_by_name, is_deleted
         FROM ap_payments
        WHERE supplier_key = ? AND COALESCE(is_deleted, 0) = 0 ${companySql}
        ORDER BY COALESCE(confirmed_at, created_at, invoice_date) ASC, id ASC`, params,
    );
  }

  async getInvoiceFxStates(supplierKey: number, companyKey?: number) {
    const params: any[] = [supplierKey];
    const companySql = companyKey ? ' AND company_key = ?' : '';
    if (companyKey) params.push(companyKey);
    return this.accountsDs.query(
      `SELECT source_invoice_id, supplier_key, invoice_number, currency_code,
              total_amount, outstanding_amount, exchange_rate, invoice_fx_rate,
              payment_fx_rate, payment_date, book_value, realized_fx_total,
              last_revaluated_rate, last_revaluated_at, status
         FROM ap_invoice_state
        WHERE supplier_key = ? ${companySql}`,
      params,
    );
  }

  async getFxRevaluations(supplierKey: number, companyKey?: number) {
    const params: any[] = [supplierKey];
    const companySql = companyKey ? ' AND r.company_key = ?' : '';
    if (companyKey) params.push(companyKey);
    return this.accountsDs.query(
      `SELECT l.id, l.source_invoice_id, l.party_key, l.old_rate, l.new_rate,
              l.foreign_amount, l.variance, l.created_at, r.revaluation_date,
              r.status AS run_status, r.id AS run_id
         FROM fx_revaluation_lines l
         INNER JOIN fx_revaluation_run r ON r.id = l.run_id
        WHERE r.module = 'AP' AND r.status = 'POSTED'
          AND COALESCE(r.reversed, 0) = 0 AND l.party_key = ? ${companySql}
        ORDER BY r.revaluation_date ASC, l.id ASC`, params,
    );
  }
}
