// src/modules/accounting/cashier/services/cash-history-detail.service.ts
//
// Read-only detail for one cash book row (Cash History -> View).
// Purchase Expense and DMC keep using the importation detail endpoint.
// RULE: one database connection per query; merge in JavaScript.
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { CashSalesRepository } from '../repositories/cash-sales.repository';
import { fetchUserNames } from '../../../../common/utils/user-key.util';
import { SOURCE_LABEL, type CashSourceType } from '../dto/cash-voucher.dto';

type FieldType = 'text' | 'amount' | 'date';

export interface DetailField {
  label: string;
  value: string | number | Date | null;
  type: FieldType;
}

export interface DetailLines {
  title: string;
  columns: { key: string; title: string; type: FieldType }[];
  rows: Record<string, unknown>[];
}

export interface CashHistoryDetailResponse {
  success: boolean;
  message: string;
  data: {
    cashTransactionId: number;
    sourceType: string;
    sourceLabel: string;
    sourceId: number;
    direction: 'IN' | 'OUT';
    receiptNo: string;
    reference: string | null;
    paymentDate: string | Date | null;
    amount: number;
    currency: string;
    status: string;
    voucherNumber: string | null;
    receiverName: string | null;
    cashierName: string | null;
    narration: string | null;
    fields: DetailField[];
    lines: DetailLines | null;
  };
}

interface SourceDetail {
  fields: DetailField[];
  lines: DetailLines | null;
}

const field = (
  label: string,
  value: DetailField['value'] | undefined,
  type: FieldType = 'text',
): DetailField => ({ label, value: value ?? null, type });

@Injectable()
export class CashHistoryDetailService {
  private readonly hrmsDb = process.env.HRMS_DB_NAME?.trim() || 'alchem_hrms';
  private readonly userDb =
    process.env.USER_DB_NAME?.trim() || 'alchem_user_service';

  constructor(
    @InjectDataSource() private readonly accountsDs: DataSource,
    @InjectDataSource('inventory') private readonly inventoryDs: DataSource,
    @InjectDataSource('users') private readonly usersDs: DataSource,
    private readonly cashSalesRepo: CashSalesRepository,
  ) {}

  async getDetail(
    cashTransactionId: number,
  ): Promise<CashHistoryDetailResponse> {
    const rows = await this.accountsDs.query(
      `SELECT * FROM cash_transactions
       WHERE id = ? AND status <> 'CANCELLED' LIMIT 1`,
      [cashTransactionId],
    );
    const ct = rows?.[0];
    if (!ct) throw new NotFoundException('Cash transaction not found.');

    const sourceType = String(ct.source_type);
    const sourceId = Number(ct.source_id);
    const paidBy = Number(ct.paid_by);

    const [names, source] = await Promise.all([
      fetchUserNames(this.usersDs, paidBy > 0 ? [paidBy] : []),
      this.loadSource(sourceType, sourceId, cashTransactionId),
    ]);

    return {
      success: true,
      message: 'Cash transaction detail fetched successfully',
      data: {
        cashTransactionId: Number(ct.id),
        sourceType,
        sourceLabel: SOURCE_LABEL[sourceType as CashSourceType] ?? sourceType,
        sourceId,
        direction: ct.direction as 'IN' | 'OUT',
        receiptNo: ct.voucher_number || `CT-${ct.id}`,
        reference: ct.source_ref ?? null,
        paymentDate: ct.payment_date,
        amount: Number(ct.local_amount ?? ct.amount ?? 0),
        currency: String(
          ct.local_currency || ct.currency_code || 'BIF',
        ).toUpperCase(),
        status: ct.status,
        voucherNumber: ct.voucher_number ?? null,
        receiverName: ct.receiver_name ?? null,
        cashierName:
          paidBy > 0 ? (names.get(paidBy) ?? `User #${paidBy}`) : null,
        narration: ct.narration ?? null,
        fields: source.fields,
        lines: source.lines,
      },
    };
  }

  private loadSource(
    sourceType: string,
    sourceId: number,
    cashTransactionId: number,
  ): Promise<SourceDetail> {
    switch (sourceType) {
      case 'SI_EXPENSE':
        return this.loadSti(sourceId, cashTransactionId);
      case 'EMPLOYEE_ADVANCE':
        return this.loadEmployee('ADVANCE', sourceId);
      case 'EMPLOYEE_CLAIM':
        return this.loadEmployee('CLAIM', sourceId);
      case 'CASH_SALES_INVOICE':
        return this.loadCashSale(sourceId);
      default:
        return Promise.resolve({ fields: [], lines: null });
    }
  }

  /** Single STI payment, or all STIs of a merged payment. */
  private async loadSti(
    expenseId: number,
    cashTransactionId: number,
  ): Promise<SourceDetail> {
    const groups = await this.accountsDs.query(
      `SELECT * FROM sti_payment_groups WHERE cash_transaction_id = ? LIMIT 1`,
      [cashTransactionId],
    );
    const group = groups?.[0];

    if (group) {
      const items = await this.accountsDs.query(
        `SELECT * FROM sti_payment_group_items WHERE group_id = ? ORDER BY id`,
        [group.id],
      );
      return {
        fields: [
          field('Payment No.', group.group_no),
          field('Client', group.client_name),
          field('No. of STIs', String(group.expense_count)),
        ],
        lines: {
          title: 'Merged STI Expenses',
          columns: [
            { key: 'expenseNo', title: 'STI No.', type: 'text' },
            { key: 'salesInvoiceNo', title: 'Sales Invoice', type: 'text' },
            { key: 'contactPerson', title: 'Contact', type: 'text' },
            { key: 'expenseType', title: 'Type', type: 'text' },
            { key: 'amount', title: 'Amount', type: 'amount' },
          ],
          rows: items.map((i: any) => ({
            id: Number(i.id),
            expenseNo: i.expense_no,
            salesInvoiceNo: i.sales_invoice_no,
            contactPerson: i.contact_person_name,
            expenseType: i.expense_type,
            amount: Number(i.amount ?? 0),
          })),
        },
      };
    }

    const rows = await this.accountsDs.query(
      `SELECT * FROM sti_expense_details WHERE expense_id = ? LIMIT 1`,
      [expenseId],
    );
    const e = rows?.[0];
    if (!e) return { fields: [], lines: null };

    return {
      fields: [
        field('STI No.', e.expense_no),
        field('Sales Invoice', e.sales_invoice_no),
        field('Client', e.client_name),
        field('Contact Person', e.contact_person_name),
        field('Expense Type', e.expense_type),
        field('Accounting Status', e.accounting_status || 'PENDING'),
        field('R1', e.r1),
        field('R2', e.r2),
      ],
      lines: null,
    };
  }

  /** Employee advance or expense claim (HRMS). No status filter: it is already paid. */
  private async loadEmployee(
    kind: 'ADVANCE' | 'CLAIM',
    id: number,
  ): Promise<SourceDetail> {
    const h = `\`${this.hrmsDb}\``;
    const u = `\`${this.userDb}\``;
    const isAdvance = kind === 'ADVANCE';

    const [headers, accRows] = await Promise.all([
      this.inventoryDs.query(
        `
        SELECT
          ${isAdvance ? 't.advance_id' : 't.claim_no'} AS ref_no,
          ${isAdvance ? 't.date_of_creation' : 't.claim_date'} AS doc_date,
          t.purpose,
          CONCAT_WS(' ', u.first_name, NULLIF(u.middle_name, ''), u.last_name) AS employee_name
        FROM ${h}.${isAdvance ? 'expense_advance_request' : 'expense_claim'} t
        LEFT JOIN ${u}.users u ON u.user_key = t.employee_id
        WHERE t.id = ?
        LIMIT 1
        `,
        [id],
      ),
      this.accountsDs.query(
        `SELECT expense_voucher_number, expense_booked_at, payment_voucher_number
         FROM employee_expense_accounting
         WHERE expense_kind = ? AND record_id = ? LIMIT 1`,
        [kind, id],
      ),
    ]);
    const d = headers?.[0];
    const acc = accRows?.[0];
    if (!d) return { fields: [], lines: null };

    const items = await this.inventoryDs.query(
      `
      SELECT
        li.id,
        COALESCE(
          m.expense_name,
          NULLIF(TRIM(li.expense_name), '')
          ${isAdvance ? '' : `, NULLIF(TRIM(li.expense_category), ''), NULLIF(TRIM(li.description), '')`}
        ) AS expense_name,
        li.payment_mode
      FROM ${h}.${isAdvance ? 'expense_advance_line_item' : 'expense_line_item'} li
      LEFT JOIN ${h}.expense_master m ON m.expense_id = li.expense_master_id
      WHERE li.${isAdvance ? 'expense_advance_id' : 'expense_claim_id'} = ?
      ORDER BY li.id
      `,
      [id],
    );

    return {
      fields: [
        field(isAdvance ? 'Advance No.' : 'Claim No.', d.ref_no),
        field('Document Date', d.doc_date, 'date'),
        field('Employee', d.employee_name),
        field('Purpose', d.purpose),
        field('Booked Expense JV', acc?.expense_voucher_number),
        field('Booked Date', acc?.expense_booked_at, 'date'),
        field('Payment Voucher', acc?.payment_voucher_number),
      ],
      lines: {
        title: 'Expense Lines',
        columns: [
          { key: 'expenseName', title: 'Expense', type: 'text' },
          { key: 'paymentMode', title: 'Payment Mode', type: 'text' },
        ],
        rows: items.map((i: any) => ({
          id: Number(i.id),
          expenseName: i.expense_name,
          paymentMode: i.payment_mode,
        })),
      },
    };
  }

  private async loadCashSale(invoiceId: number): Promise<SourceDetail> {
    const names = await this.cashSalesRepo.findNames([invoiceId]);
    const s = names.get(invoiceId);
    if (!s) return { fields: [], lines: null };

    return {
      fields: [
        field('Sales Invoice', s.invoiceNo),
        field('Client', s.clientName),
        field('Subtotal', s.netAmount + s.discountAmount, 'amount'),
        field('Discount', s.discountAmount, 'amount'),
        field('Tax', s.taxAmount, 'amount'),
        field('Invoice Total', s.netAmount + s.taxAmount, 'amount'),
      ],
      lines: null,
    };
  }
}