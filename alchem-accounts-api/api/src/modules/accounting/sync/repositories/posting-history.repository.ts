import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

export interface PostingHistoryQuery {
  skip?: number;
  limit?: number;
  search?: string;
  referenceType?: string;
  voucherType?: string;
  status?: string;
  companyId?: number;
  branchId?: number;
  fromDate?: string;
  toDate?: string;
}

@Injectable()
export class PostingHistoryRepository {
  private readonly logger = new Logger(PostingHistoryRepository.name);

  constructor(
    @InjectDataSource('default')
    private readonly dataSource: DataSource,
  ) {}

  public async getPostingHistory(
    query: PostingHistoryQuery,
  ): Promise<{ total: number; rows: any[] }> {
    const {
      skip = 0,
      limit = 20,
      search,
      referenceType,
      voucherType,
      status,
      companyId,
      branchId,
      fromDate,
      toDate,
    } = query;

    const qb = this.dataSource
      .createQueryBuilder('journal_entries', 'je')
      .leftJoin('journal_lines', 'jl', 'jl.journal_id = je.id')
      .leftJoin('general_ledger_entries', 'gle', 'gle.journal_entry_id = je.id')
      .select([
        'je.id AS journalId',
        'je.date AS postingDate',
        'je.voucher_number AS voucherNumber',
        'je.voucher_type AS voucherType',
        'je.reference_type AS referenceType',
        'je.reference_id AS referenceId',
        'je.reference_number AS referenceNumber',
        'je.description AS description',
        'je.company_id AS companyId',
        'je.branch_id AS branchId',
        'je.currency AS currency',
        'je.exchange_rate AS exchangeRate',
        'je.posted_by AS postedBy',
        'je.posted_at AS postedAt',
        'je.is_posted AS isPosted',
        'COUNT(DISTINCT jl.id) AS journalLineCount',
        'COUNT(DISTINCT gle.id) AS lineCount',
        'SUM(jl.debit) AS totalDebit',
        'SUM(jl.credit) AS totalCredit',
      ])
      .groupBy('je.id')
      .addGroupBy('je.date')
      .addGroupBy('je.voucher_number')
      .addGroupBy('je.voucher_type')
      .addGroupBy('je.reference_type')
      .addGroupBy('je.reference_id')
      .addGroupBy('je.reference_number')
      .addGroupBy('je.description')
      .addGroupBy('je.company_id')
      .addGroupBy('je.branch_id')
      .addGroupBy('je.currency')
      .addGroupBy('je.exchange_rate')
      .addGroupBy('je.posted_by')
      .addGroupBy('je.posted_at')
      .addGroupBy('je.is_posted');

    // Filters
    if (search) {
      qb.andWhere(
        '(je.voucher_number LIKE :search OR je.reference_number LIKE :search OR je.description LIKE :search OR je.reference_type LIKE :search OR je.voucher_type LIKE :search)',
        { search: `%${search}%` },
      );
    }

    if (referenceType) {
      qb.andWhere('je.reference_type = :referenceType', { referenceType });
    }

    if (voucherType) {
      qb.andWhere('je.voucher_type = :voucherType', { voucherType });
    }

    if (companyId) {
      qb.andWhere('je.company_id = :companyId', { companyId });
    }

    if (branchId) {
      qb.andWhere('je.branch_id = :branchId', { branchId });
    }

    if (fromDate) {
      qb.andWhere('je.date >= :fromDate', { fromDate });
    }

    if (toDate) {
      qb.andWhere('je.date <= :toDate', { toDate });
    }

    if (status === 'POSTED') {
      qb.andWhere('je.is_posted = 1');
    } else if (status === 'DRAFT') {
      qb.andWhere('je.is_posted = 0');
    }

    // Count query
    const countQb = qb.clone();
    const totalResult = await countQb
      .select('COUNT(DISTINCT je.id) as total')
      .getRawOne();
    const total = Number(totalResult?.total || 0);

    // Main query with pagination and ordering
    const rows = await qb
      .orderBy('je.date', 'DESC')
      .addOrderBy('je.id', 'DESC')
      .limit(Number(limit))
      .offset(Number(skip))
      .getRawMany();

    const formattedRows = rows.map((row: any) => ({
      journalId: Number(row.journalId),
      postingDate: row.postingDate,
      voucherNumber: row.voucherNumber,
      voucherType: row.voucherType,
      referenceType: row.referenceType,
      referenceId: row.referenceId ? Number(row.referenceId) : null,
      referenceNumber: row.referenceNumber,
      description: row.description,
      companyId: row.companyId ? Number(row.companyId) : null,
      branchId: row.branchId ? Number(row.branchId) : null,
      currency: row.currency,
      exchangeRate: Number(row.exchangeRate || 1),
      postedBy: row.postedBy ? Number(row.postedBy) : null,
      postedAt: row.postedAt,
      status: row.isPosted === 1 ? 'POSTED' : 'DRAFT',
      totalDebit: Number(row.totalDebit || 0),
      totalCredit: Number(row.totalCredit || 0),
      lineCount: Number(row.lineCount || 0),
      journalLineCount: Number(row.journalLineCount || 0),
      balanced: Math.abs(Number(row.totalDebit || 0) - Number(row.totalCredit || 0)) < 0.001,
    }));

    return { total, rows: formattedRows };
  }

  public async getJournalHeader(journalId: number): Promise<any> {
    const header = await this.dataSource
      .createQueryBuilder('journal_entries', 'je')
      .select([
        'je.id AS journalId',
        'je.date AS postingDate',
        'je.description AS description',
        'je.company_id AS companyId',
        'je.branch_id AS branchId',
        'je.currency AS currency',
        'je.exchange_rate AS exchangeRate',
        'je.reference_type AS referenceType',
        'je.reference_id AS referenceId',
        'je.reference_number AS referenceNumber',
        'je.voucher_type AS voucherType',
        'je.voucher_number AS voucherNumber',
        'je.is_posted AS isPosted',
        'je.posted_at AS postedAt',
        'je.posted_by AS postedBy',
        'je.fiscal_period_id AS fiscalPeriodId',
      ])
      .where('je.id = :journalId', { journalId })
      .getRawOne();

    if (!header) {
      throw new NotFoundException(`Journal entry ${journalId} not found`);
    }

    return {
      journalId: Number(header.journalId),
      postingDate: header.postingDate,
      description: header.description,
      companyId: header.companyId ? Number(header.companyId) : null,
      branchId: header.branchId ? Number(header.branchId) : null,
      currency: header.currency,
      exchangeRate: Number(header.exchangeRate || 1),
      referenceType: header.referenceType,
      referenceId: header.referenceId ? Number(header.referenceId) : null,
      referenceNumber: header.referenceNumber,
      voucherType: header.voucherType,
      voucherNumber: header.voucherNumber,
      status: header.isPosted === 1 ? 'POSTED' : 'DRAFT',
      postedAt: header.postedAt,
      postedBy: header.postedBy ? Number(header.postedBy) : null,
      fiscalPeriodId: header.fiscalPeriodId ? Number(header.fiscalPeriodId) : null,
    };
  }

  public async getJournalLines(journalId: number): Promise<any[]> {
    const lines = await this.dataSource
      .createQueryBuilder('journal_lines', 'jl')
      .leftJoin('chart_of_accounts', 'coa', 'coa.id = jl.account_id')
      .select([
        'jl.id AS lineId',
        'jl.account_id AS accountId',
        'coa.code AS accountCode',
        'coa.name AS accountName',
        'coa.account_type AS accountType',
        'jl.debit AS debit',
        'jl.credit AS credit',
        'jl.line_description AS lineDescription',
      ])
      .where('jl.journal_id = :journalId', { journalId })
      .orderBy('jl.id', 'ASC')
      .getRawMany();

    return lines.map((line: any) => ({
      lineId: Number(line.lineId),
      accountId: Number(line.accountId),
      accountCode: line.accountCode,
      accountName: line.accountName,
      accountType: line.accountType,
      debit: Number(line.debit || 0),
      credit: Number(line.credit || 0),
      lineDescription: line.lineDescription,
    }));
  }

  public async getLedgerEntries(journalId: number): Promise<any[]> {
    const entries = await this.dataSource
      .createQueryBuilder('general_ledger_entries', 'gle')
      .leftJoin('chart_of_accounts', 'coa', 'coa.id = gle.account_id')
      .select([
        'gle.id AS ledgerId',
        'gle.posting_date AS postingDate',
        'gle.account_id AS accountId',
        'coa.code AS accountCode',
        'coa.name AS accountName',
        'coa.account_type AS accountType',
        'gle.debit AS debit',
        'gle.credit AS credit',
        'gle.description AS description',
        'gle.reference_number AS referenceNumber',
        'gle.currency AS currency',
        'gle.exchange_rate AS exchangeRate',
        'gle.posted_by AS postedBy',
      ])
      .where('gle.journal_entry_id = :journalId', { journalId })
      .orderBy('gle.id', 'ASC')
      .getRawMany();

    return entries.map((entry: any) => ({
      ledgerId: Number(entry.ledgerId),
      postingDate: entry.postingDate,
      accountId: Number(entry.accountId),
      accountCode: entry.accountCode,
      accountName: entry.accountName,
      accountType: entry.accountType,
      debit: Number(entry.debit || 0),
      credit: Number(entry.credit || 0),
      description: entry.description,
      referenceNumber: entry.referenceNumber,
      currency: entry.currency,
      exchangeRate: Number(entry.exchangeRate || 1),
      postedBy: entry.postedBy ? Number(entry.postedBy) : null,
    }));
  }

  public async getPostingSummary(): Promise<any> {
    const summary = await this.dataSource
      .createQueryBuilder('journal_entries', 'je')
      .select([
        'COUNT(*) AS totalPosted',
        "SUM(CASE WHEN je.reference_type = 'PURCHASE' THEN 1 ELSE 0 END) AS purchaseInvoices",
        "SUM(CASE WHEN je.reference_type = 'SALES' THEN 1 ELSE 0 END) AS salesInvoices",
        "SUM(CASE WHEN je.voucher_type = 'CUSTOMER_PAYMENT' THEN 1 ELSE 0 END) AS customerPayments",
        "SUM(CASE WHEN je.voucher_type = 'SUPPLIER_PAYMENT' THEN 1 ELSE 0 END) AS supplierPayments",
        "SUM(CASE WHEN je.voucher_type = 'JOURNAL' THEN 1 ELSE 0 END) AS manualJournals",
        "SUM(CASE WHEN je.voucher_type = 'RECEIPT' THEN 1 ELSE 0 END) AS receiptVouchers",
        "SUM(CASE WHEN je.voucher_type = 'PAYMENT' THEN 1 ELSE 0 END) AS paymentVouchers",
        "SUM(CASE WHEN je.voucher_type = 'CONTRA' THEN 1 ELSE 0 END) AS contraVouchers",
      ])
      .where('je.is_posted = 1')
      .getRawOne();

    return {
      totalPosted: Number(summary?.totalPosted || 0),
      purchaseInvoices: Number(summary?.purchaseInvoices || 0),
      salesInvoices: Number(summary?.salesInvoices || 0),
      customerPayments: Number(summary?.customerPayments || 0),
      supplierPayments: Number(summary?.supplierPayments || 0),
      manualJournals: Number(summary?.manualJournals || 0),
      receiptVouchers: Number(summary?.receiptVouchers || 0),
      paymentVouchers: Number(summary?.paymentVouchers || 0),
      contraVouchers: Number(summary?.contraVouchers || 0),
    };
  }

  public async getVoucher(voucherNumber: string): Promise<any> {
    const voucher = await this.dataSource
      .createQueryBuilder('journal_entries', 'je')
      .where('je.voucher_number = :voucherNumber', { voucherNumber })
      .getRawOne();

    if (!voucher) {
      throw new NotFoundException(`Voucher ${voucherNumber} not found`);
    }

    return this.getJournalHeader(voucher.id);
  }

  public async getReferenceHistory(
    referenceType: string,
    referenceId: number,
  ): Promise<any[]> {
    const entries = await this.dataSource
      .createQueryBuilder('journal_entries', 'je')
      .select([
        'je.id AS journalId',
        'je.date AS postingDate',
        'je.voucher_number AS voucherNumber',
        'je.voucher_type AS voucherType',
        'je.reference_type AS referenceType',
        'je.reference_id AS referenceId',
        'je.reference_number AS referenceNumber',
        'je.description AS description',
        'je.is_posted AS isPosted',
        'je.posted_at AS postedAt',
      ])
      .where('je.reference_type = :referenceType', { referenceType })
      .andWhere('je.reference_id = :referenceId', { referenceId })
      .orderBy('je.date', 'DESC')
      .addOrderBy('je.id', 'DESC')
      .getRawMany();

    return entries.map((entry: any) => ({
      journalId: Number(entry.journalId),
      postingDate: entry.postingDate,
      voucherNumber: entry.voucherNumber,
      voucherType: entry.voucherType,
      referenceType: entry.referenceType,
      referenceId: Number(entry.referenceId),
      referenceNumber: entry.referenceNumber,
      description: entry.description,
      status: entry.isPosted === 1 ? 'POSTED' : 'DRAFT',
      postedAt: entry.postedAt,
    }));
  }

  public async getPostedTodayCount(): Promise<number> {
    const row = await this.dataSource.query(
      `
      SELECT COUNT(*) AS cnt
      FROM journal_entries
      WHERE is_posted = 1
        AND DATE(COALESCE(posted_at, date)) = CURDATE()
      `,
    );
    return Number(row?.[0]?.cnt ?? 0);
  }

  public async getFailedCount(): Promise<number> {
    // Optional: if you track failures in accounting_sync_log
    const row = await this.dataSource.query(
      `
      SELECT COUNT(*) AS cnt
      FROM accounting_sync_log
      WHERE status = 'FAILED'
        AND DATE(COALESCE(updated_at, created_at)) = CURDATE()
      `,
    );
    return Number(row?.[0]?.cnt ?? 0);
  }
}