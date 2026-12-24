// src/modules/accounting/cashier/services/credit-client-payment.service.ts
//
// Read side of "Credit Client Payment" (list + view).
// Creating a payment still goes through CashierCustomerReceiptService.receive().
// One database connection per query; names are merged in JavaScript.
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { Brackets, DataSource, Repository, SelectQueryBuilder } from 'typeorm';

import { ARReceipt } from '../../entities/ar-receipt.entity';
import { ARReceiptAllocation } from '../../entities/ar-receipt-allocation.entity';
import { ARInvoiceState } from '../../entities/ar-invoice-state.entity';
import { CreditClientPaymentQueryDto } from '../dto/credit-client-payment-query.dto';

const toYmd = (v: any): string | null => {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  if (Number.isNaN(d.getTime())) return typeof v === 'string' ? v.slice(0, 10) : null;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

@Injectable()
export class CreditClientPaymentService {
  constructor(
    @InjectRepository(ARReceipt) private readonly receiptRepo: Repository<ARReceipt>,
    @InjectRepository(ARReceiptAllocation) private readonly allocRepo: Repository<ARReceiptAllocation>,
    @InjectRepository(ARInvoiceState) private readonly invoiceRepo: Repository<ARInvoiceState>,
    @InjectDataSource() private readonly accountsDs: DataSource,
    @InjectDataSource('sales') private readonly salesDs: DataSource,
  ) {}

  // ── helpers ─────────────────────────────────────────────────────────────
  private async clientNames(ids: number[]): Promise<Map<number, string>> {
    const out = new Map<number, string>();
    const uniq = [...new Set(ids.filter((n) => Number.isFinite(n) && n > 0))];
    if (!uniq.length) return out;
    const rows = await this.salesDs.query(
      `SELECT client_id, client_name FROM client_master WHERE client_id IN (${uniq.map(() => '?').join(',')})`,
      uniq,
    );
    for (const r of rows) out.set(Number(r.client_id), String(r.client_name ?? ''));
    return out;
  }

  private async searchClientIds(term: string): Promise<number[]> {
    const rows = await this.salesDs.query(
      `SELECT client_id FROM client_master WHERE client_name LIKE ? LIMIT 500`,
      [`%${term}%`],
    );
    return rows.map((r: any) => Number(r.client_id));
  }

  /** Filters are written against alias `r` (ar_receipts) so they work for any query joined to it. */
  private applyFilters(
    qb: SelectQueryBuilder<any>,
    q: CreditClientPaymentQueryDto,
    searchClientIds: number[],
  ) {
    if (q.clientId) qb.andWhere('r.client_id = :clientId', { clientId: q.clientId });
    if (q.status) qb.andWhere('r.receipt_status = :status', { status: q.status });
    if (q.mode) qb.andWhere('r.receipt_mode = :mode', { mode: q.mode });
    if (q.paymentType === 'AGAINST_INVOICE') {
      qb.andWhere(
        'EXISTS (SELECT 1 FROM ar_receipt_allocation filter_alloc WHERE filter_alloc.receipt_id = r.receipt_id AND filter_alloc.allocated_amount > 0)',
      );
    } else if (q.paymentType === 'ON_ACCOUNT' || q.paymentType === 'ADVANCE') {
      qb.andWhere(
        'NOT EXISTS (SELECT 1 FROM ar_receipt_allocation filter_alloc WHERE filter_alloc.receipt_id = r.receipt_id AND filter_alloc.allocated_amount > 0)',
      ).andWhere(
        'EXISTS (SELECT 1 FROM ar_unallocated_balance filter_balance WHERE filter_balance.source_receipt_id = r.receipt_id AND filter_balance.balance_type = :paymentType)',
        { paymentType: q.paymentType },
      );
    }
    if (q.fromDate) qb.andWhere('DATE(r.receipt_date) >= :fromDate', { fromDate: q.fromDate });
    if (q.toDate) qb.andWhere('DATE(r.receipt_date) <= :toDate', { toDate: q.toDate });
    if (q.search?.trim()) {
      const s = `%${q.search.trim()}%`;
      qb.andWhere(
        new Brackets((b) => {
          b.where('r.receipt_no LIKE :s', { s })
            .orWhere('r.bank_reference LIKE :s', { s })
            .orWhere('r.cheque_number LIKE :s', { s })
            .orWhere(
              `EXISTS (SELECT 1 FROM ar_receipt_allocation search_alloc
                INNER JOIN ar_invoice_state search_inv
                  ON search_inv.invoice_state_id = search_alloc.invoice_state_id
                WHERE search_alloc.receipt_id = r.receipt_id
                  AND search_inv.invoice_no LIKE :s)`,
              { s },
            );
          if (searchClientIds.length) {
            b.orWhere('r.client_id IN (:...searchClientIds)', { searchClientIds });
          }
        }),
      );
    }
  }

  private async paymentTypes(
    receiptIds: number[],
    allocated: Map<number, number>,
  ): Promise<Map<number, string>> {
    const out = new Map<number, string>();
    const pending = receiptIds.filter((id) => (allocated.get(id) ?? 0) <= 0);
    for (const id of receiptIds) if ((allocated.get(id) ?? 0) > 0) out.set(id, 'AGAINST_INVOICE');
    if (pending.length) {
      const rows = await this.accountsDs.query(
        `SELECT source_receipt_id, balance_type FROM ar_unallocated_balance
         WHERE source_receipt_id IN (${pending.map(() => '?').join(',')})`,
        pending,
      );
      for (const r of rows) out.set(Number(r.source_receipt_id), String(r.balance_type));
    }
    for (const id of pending) if (!out.has(id)) out.set(id, 'ON_ACCOUNT');
    return out;
  }

  // ── list ────────────────────────────────────────────────────────────────
  async list(q: CreditClientPaymentQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const ids = q.search?.trim() ? await this.searchClientIds(q.search.trim()) : [];

    const listQb = this.receiptRepo.createQueryBuilder('r');
    this.applyFilters(listQb, q, ids);
    listQb.orderBy('r.receipt_date', 'DESC').addOrderBy('r.receipt_id', 'DESC')
      .skip((page - 1) * limit).take(limit);
    const [receipts, total] = await listQb.getManyAndCount();

    const sumQb = this.receiptRepo.createQueryBuilder('r')
      .select('COALESCE(SUM(r.receipt_amount), 0)', 'total');
    this.applyFilters(sumQb, q, ids);

    const allocSumQb = this.allocRepo.createQueryBuilder('a')
      .innerJoin(ARReceipt, 'r', 'r.receipt_id = a.receipt_id')
      .select('COALESCE(SUM(a.allocated_amount), 0)', 'total');
    this.applyFilters(allocSumQb, q, ids);

    const [sumRow, allocSumRow] = await Promise.all([sumQb.getRawOne(), allocSumQb.getRawOne()]);

    const receiptIds = receipts.map((r) => r.receipt_id);
    const allocated = new Map<number, number>();
    if (receiptIds.length) {
      const rows = await this.allocRepo.createQueryBuilder('a')
        .select('a.receipt_id', 'receipt_id')
        .addSelect('SUM(a.allocated_amount)', 'amt')
        .where('a.receipt_id IN (:...receiptIds)', { receiptIds })
        .groupBy('a.receipt_id')
        .getRawMany();
      for (const r of rows) allocated.set(Number(r.receipt_id), Number(r.amt));
    }
    const [names, types] = await Promise.all([
      this.clientNames(receipts.map((r) => Number(r.client_id))),
      this.paymentTypes(receiptIds, allocated),
    ]);

    const receiptTotal = Number(sumRow?.total ?? 0);
    const allocatedTotal = Number(allocSumRow?.total ?? 0);

    return {
      success: true,
      data: receipts.map((r: any) => {
        const amount = Number(r.receipt_amount);
        const alloc = allocated.get(r.receipt_id) ?? 0;
        return {
          receipt_id: r.receipt_id,
          receipt_no: r.receipt_no,
          receipt_date: toYmd(r.receipt_date),
          client_id: Number(r.client_id),
          client_name: names.get(Number(r.client_id)) || `Client #${r.client_id}`,
          receipt_amount: amount,
          allocated_amount: alloc,
          unallocated_amount: Math.max(0, amount - alloc),
          receipt_mode: r.receipt_mode,
          payment_type: types.get(r.receipt_id) ?? 'ON_ACCOUNT',
          receipt_status: r.receipt_status,
          bank_name: r.bank_name ?? null,
          bank_reference: r.bank_reference ?? null,
          cheque_number: r.cheque_number ?? null,
          created_by: r.created_by ?? null,
        };
      }),
      total,
      page,
      limit,
      summary: {
        count: total,
        receipt_total: receiptTotal,
        allocated_total: allocatedTotal,
        unallocated_total: Math.max(0, receiptTotal - allocatedTotal),
      },
    };
  }

  // ── detail ──────────────────────────────────────────────────────────────
  async detail(receiptId: number) {
    const r: any = await this.receiptRepo.findOne({
      where: { receipt_id: receiptId },
      relations: { allocations: true, paymentDetail: true },
    });
    if (!r) throw new NotFoundException(`Credit client payment ${receiptId} not found.`);

    const allocations: any[] = r.allocations ?? [];
    const stateIds = allocations.map((a) => Number(a.invoice_state_id));
    const [states, names, ledgerRows, cashRows] = await Promise.all([
      stateIds.length
        ? this.invoiceRepo.createQueryBuilder('i')
            .where('i.invoice_state_id IN (:...stateIds)', { stateIds }).getMany()
        : Promise.resolve([] as ARInvoiceState[]),
      this.clientNames([Number(r.client_id)]),
      r.ledger_account_id
        ? this.accountsDs.query(`SELECT code, name FROM chart_of_accounts WHERE id = ? LIMIT 1`, [r.ledger_account_id])
        : Promise.resolve([]),
      this.accountsDs.query(
        `SELECT id FROM cash_transactions
         WHERE source_type = 'AR_RECEIPT' AND source_id = ? AND status <> 'CANCELLED'
         ORDER BY id DESC LIMIT 1`,
        [receiptId],
      ),
    ]);
    const stateMap = new Map<number, any>(states.map((s: any) => [Number(s.invoice_state_id), s]));

    const allocatedTotal = allocations.reduce((s, a) => s + Number(a.allocated_amount), 0);
    const allocMap = new Map([[receiptId, allocatedTotal]]);
    const types = await this.paymentTypes([receiptId], allocMap);
    const amount = Number(r.receipt_amount);
    const pd: any = r.paymentDetail ?? null;

    return {
      success: true,
      data: {
        receipt_id: r.receipt_id,
        receipt_no: r.receipt_no,
        receipt_date: toYmd(r.receipt_date),
        client_id: Number(r.client_id),
        client_name: names.get(Number(r.client_id)) || `Client #${r.client_id}`,
        receipt_amount: amount,
        allocated_amount: allocatedTotal,
        unallocated_amount: Math.max(0, amount - allocatedTotal),
        receipt_mode: r.receipt_mode,
        payment_type: types.get(receiptId) ?? 'ON_ACCOUNT',
        receipt_status: r.receipt_status,
        bank_name: r.bank_name ?? pd?.bank_name ?? null,
        bank_reference: r.bank_reference ?? pd?.transaction_id ?? null,
        cheque_number: r.cheque_number ?? pd?.cheque_number ?? null,
        cheque_date: toYmd(r.cheque_date ?? pd?.cheque_date),
        remarks: r.remarks ?? null,
        created_by: r.created_by ?? null,
        confirmed_by: r.confirmed_by ?? null,
        confirmed_at: r.confirmed_at ?? null,
        ledger_account_id: r.ledger_account_id ?? null,
        ledger_code: ledgerRows?.[0]?.code ?? null,
        ledger_name: ledgerRows?.[0]?.name ?? null,
        cash_transaction_id: cashRows?.[0]?.id != null ? Number(cashRows[0].id) : null,
        clearance_status: pd?.clearance_status ?? null,
        clearance_date: toYmd(pd?.clearance_date),
        clearance_remarks: pd?.clearance_remarks ?? null,
        allocations: allocations.map((a) => {
          const st = stateMap.get(Number(a.invoice_state_id));
          return {
            invoice_state_id: Number(a.invoice_state_id),
            invoice_no: st?.invoice_no ?? `INV-${a.invoice_state_id}`,
            invoice_date: toYmd(st?.invoice_date),
            allocated_amount: Number(a.allocated_amount),
          };
        }),
      },
    };
  }
}