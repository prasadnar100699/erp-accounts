// src/modules/accounting/cashier/services/cash-voucher.service.ts
import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  StreamableFile,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import * as fs from 'fs';
import * as path from 'path';
import {
  CashStatus,
  CashVoucherItemDto,
  CashVoucherListResponseDto,
  CashVoucherQueryDto,
  PURCHASE_EXPENSE_DOC_CATEGORY,
} from '../dto/cash-voucher.dto';
import { CashVoucherRepository } from '../repositories/cash-voucher.repository';

@Injectable()
export class CashVoucherService {
  private readonly logger = new Logger(CashVoucherService.name);

  constructor(
    private readonly repo: CashVoucherRepository,
    @InjectDataSource('users') private readonly usersDs: DataSource,
  ) {}

  /**
   * Unified Cash Payments list for Cash Desk → Payment tab.
   * Sources: SI_EXPENSE, PURCHASE_EXPENSE, DMC, employee advances and claims (+ PAYROLL when available).
   */
  async getCashPayments(
    query: CashVoucherQueryDto,
  ): Promise<CashVoucherListResponseDto> {
    try {
      const [si, pe, dmc, employeeExpenses] = await Promise.all([
        this.repo.findSiExpensePaymentRows(query.companyKey),
        this.repo.findPurchaseExpensePaymentRows(query.companyKey),
        this.repo.findDmcPaymentRows(query.companyKey),
        this.repo.findEmployeeExpensePaymentRows(query.companyKey),
      ]);

      let rows = [...si, ...pe, ...dmc, ...employeeExpenses];

      rows = this.applyFilters(rows, query, 'PAYMENT');
      rows.sort(
        (a, b) =>
          new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime(),
      );

      rows = await this.enrichPreparedBy(rows);

      const page = query.page ?? 1;
      const limit = query.limit ?? 200;
      const total = rows.length;
      const slice = rows.slice((page - 1) * limit, page * limit);

      return new CashVoucherListResponseDto(
        slice,
        page,
        limit,
        total,
        'Cash payments fetched successfully',
      );
    } catch (error) {
      this.logger.error(
        `getCashPayments failed: ${(error as Error).message}`,
        (error as Error).stack,
      );
      throw new HttpException(
        'Failed to fetch cash payments',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  private applyFilters(
    rows: CashVoucherItemDto[],
    query: CashVoucherQueryDto,
    direction: 'PAYMENT' | 'RECEIVE',
  ): CashVoucherItemDto[] {
    const depts = (query.departments ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const q = (query.search ?? '').trim().toLowerCase();
    const status = query.status as CashStatus | undefined;

    return rows.filter((r) => {
      if (r.direction !== direction) return false;
      if (depts.length && !depts.includes(r.department)) return false;
      if (status && r.status !== status) return false;
      if (query.fromDate && r.date && r.date < query.fromDate) return false;
      if (query.toDate && r.date && r.date > query.toDate) return false;
      if (q) {
        const hay = [
          r.voucherNo,
          r.party,
          r.voucherType,
          r.preparedBy,
          r.approvedBy,
          r.salesInvoiceNo,
          r.remarks,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  /** Resolve paid_by user keys → display names where preparedBy is still null. */
  private async enrichPreparedBy(
    rows: CashVoucherItemDto[],
  ): Promise<CashVoucherItemDto[]> {
    // Nothing to resolve if names already set; cash_transactions paid_by is
    // filled in repo only as ids in some paths — optional enhancement:
    return rows;
  }

  async getCashSalesReceives(query: CashVoucherQueryDto): Promise<CashVoucherListResponseDto> {
    try {
      const page = query.page ?? 1;
      const limit = query.limit ?? 200;

      const { items, total, summary } = await this.repo.findCashSalesReceivePage({
        companyKey: query.companyKey,
        departmentIds: this.parseIds(query.departmentIds),
        clientIds: this.parseIds(query.clientIds),
        status:
          query.status === 'RECEIVED' || query.status === 'NOT_RECEIVED'
            ? query.status
            : undefined,
        search: query.search,
        fromDate: query.fromDate,
        toDate: query.toDate,
        page,
        limit,
      });

      return new CashVoucherListResponseDto(
        items,
        page,
        limit,
        total,
        'Cash sales receipts fetched successfully',
        summary,
      );
    } catch (error) {
      this.logger.error(
        `getCashSalesReceives failed: ${(error as Error).message}`,
        (error as Error).stack,
      );
      throw new HttpException('Failed to fetch cash sales receipts', HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  async getCashSalesPaymentModeSummary(companyKey?: number, date?: string) {
    try {
      const data = await this.repo.getCashSalesPaymentModeSummary(companyKey, date);
      return { success: true, message: "Today's Cash Sales totals fetched successfully", data };
    } catch (error) {
      this.logger.error(`getCashSalesPaymentModeSummary failed: ${(error as Error).message}`);
      throw new HttpException("Failed to fetch today's Cash Sales totals", HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  async getCashSalesReceiveFilters(companyKey?: number) {
    try {
      const data = await this.repo.findCashSalesReceiveFilters(companyKey);
      return { success: true, message: 'Cash sales receive filters fetched successfully', data };
    } catch (error) {
      this.logger.error(
        `getCashSalesReceiveFilters failed: ${(error as Error).message}`,
        (error as Error).stack,
      );
      throw new HttpException('Failed to fetch filters', HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  private parseIds(csv?: string): number[] {
    return (csv ?? '')
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isSafeInteger(n) && n > 0);
  }

  /** Streams one purchase-expense attachment, restricted to its document category. */
  async downloadAttachment(documentKey: number): Promise<StreamableFile> {
    const userDb = process.env.USER_DB_NAME?.trim() || 'alchem_user_service';
    const rows = await this.usersDs.query(
      `
      SELECT d.file_path, d.document_name
      FROM \`${userDb}\`.documents d
      JOIN \`${userDb}\`.document_category dc
        ON dc.category_key = d.doc_category_key
      WHERE d.document_key = ? AND dc.doc_category = ?
      LIMIT 1
      `,
      [documentKey, PURCHASE_EXPENSE_DOC_CATEGORY],
    );
    const doc = rows?.[0];
    if (!doc) throw new NotFoundException('Attachment not found.');

    const fileName = path.basename(
      String(doc.document_name ?? '').replace(/[\\/]/g, path.sep),
    );
    if (!fileName || fileName === '.' || fileName === '..') {
      throw new BadRequestException('Attachment has no valid file name.');
    }

    const storedPath = String(doc.file_path ?? '').trim();
    if (!storedPath) throw new NotFoundException('Attachment file not found on server.');

    const uploadsBaseDir = process.env.UPLOADS_BASE_DIR?.trim();
    const normalizedStoredPath = storedPath.replace(/[\\/]/g, path.sep);
    let directory: string;
    if (uploadsBaseDir) {
      const folder = path.basename(normalizedStoredPath);
      if (!folder || folder === '.' || folder === '..') {
        throw new NotFoundException('Attachment file not found on server.');
      }
      const base = path.resolve(uploadsBaseDir);
      directory = path.resolve(base, folder);
      const relative = path.relative(base, directory);
      if (relative.startsWith('..') || path.isAbsolute(relative)) {
        throw new BadRequestException('Invalid attachment path.');
      }
    } else {
      directory = path.resolve(normalizedStoredPath);
    }

    const fullPath = path.resolve(directory, fileName);
    if (path.dirname(fullPath) !== directory) {
      throw new BadRequestException('Invalid attachment path.');
    }

    try {
      const stat = await fs.promises.stat(fullPath);
      if (!stat.isFile()) throw new NotFoundException('Attachment file not found on server.');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        this.logger.warn(`Attachment file missing for document ${documentKey}`);
        throw new NotFoundException('Attachment file not found on server.');
      }
      throw error;
    }

    return new StreamableFile(fs.createReadStream(fullPath), {
      disposition: `attachment; filename="${encodeURIComponent(fileName)}"`,
      type: 'application/octet-stream',
    });
  }

  /** All Cash Expense page: employee advances + claims paid in cash only. */
  async getCashEmployeeExpenses(
    query: CashVoucherQueryDto,
  ): Promise<CashVoucherListResponseDto> {
    try {
      const all = await this.repo.findEmployeeExpensePaymentRows(query.companyKey);

      // Summary ignores the status filter so the KPI cards show both sides
      let base = this.applyFilters(all, { ...query, status: undefined }, 'PAYMENT');
      if (query.sourceType) base = base.filter((r) => r.sourceType === query.sourceType);
      base.sort(
        (a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime(),
      );

      // Cashier owns only the first stage of the workflow. By default, show
      // entries awaiting cash confirmation; once paid, they move to Accounts.
      // An explicit PAID filter remains available for cashier-side history.
      const rows = query.status
        ? base.filter((r) => r.status === query.status)
        : base.filter((r) => r.status === 'UNPAID');

      const sum = (rs: CashVoucherItemDto[]) => rs.reduce((s, r) => s + r.amount, 0);
      const paid = base.filter((r) => r.status === 'PAID');
      const unpaid = base.filter((r) => r.status !== 'PAID');

      const page = query.page ?? 1;
      const limit = query.limit ?? 200;

      return new CashVoucherListResponseDto(
        rows.slice((page - 1) * limit, page * limit),
        page,
        limit,
        rows.length,
        'Cash employee expenses fetched successfully',
        {
          totalCount: base.length,
          totalAmount: sum(base),
          receivedCount: paid.length,   // = paid
          receivedAmount: sum(paid),
          pendingCount: unpaid.length,  // = unpaid
          pendingAmount: sum(unpaid),
        },
      );
    } catch (error) {
      this.logger.error(
        `getCashEmployeeExpenses failed: ${(error as Error).message}`,
        (error as Error).stack,
      );
      throw new HttpException(
        'Failed to fetch cash employee expenses',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /**
   * Cashier page: Purchase / Importation & DMC expenses with CASH payment mode only.
   */
  async getCashImportationExpenses(
    query: CashVoucherQueryDto,
  ): Promise<CashVoucherListResponseDto> {
    try {
      const [pe, dmc] = await Promise.all([
        query.sourceType === 'DMC'
          ? Promise.resolve([])
          : this.repo.findPurchaseExpensePaymentRows(query.companyKey),
        query.sourceType === 'PURCHASE_EXPENSE'
          ? Promise.resolve([])
          : this.repo.findDmcPaymentRows(query.companyKey),
      ]);

      const all = [...pe, ...dmc];

      // Summary ignores status filter so KPI cards show Paid vs Unpaid totals
      let base = this.applyFilters(all, { ...query, status: undefined }, 'PAYMENT');
      if (query.sourceType) {
        base = base.filter((r) => r.sourceType === query.sourceType);
      }
      base.sort(
        (a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime(),
      );

      // Cashier owns only the first stage of the workflow. By default, show
      // entries awaiting cash confirmation; once paid, they move to Accounts.
      // An explicit PAID filter remains available for cashier-side history.
      const rows = query.status
        ? base.filter((r) => r.status === query.status)
        : base.filter((r) => r.status === 'UNPAID');

      const sum = (rs: CashVoucherItemDto[]) => rs.reduce((s, r) => s + r.amount, 0);
      const paid = base.filter((r) => r.status === 'PAID');
      const unpaid = base.filter((r) => r.status !== 'PAID');

      const page = query.page ?? 1;
      const limit = query.limit ?? 200;

      return new CashVoucherListResponseDto(
        rows.slice((page - 1) * limit, page * limit),
        page,
        limit,
        rows.length,
        'Cash importation & DMC expenses fetched successfully',
        {
          totalCount: base.length,
          totalAmount: sum(base),
          receivedCount: paid.length,
          receivedAmount: sum(paid),
          pendingCount: unpaid.length,
          pendingAmount: sum(unpaid),
        },
      );
    } catch (error) {
      this.logger.error(
        `getCashImportationExpenses failed: ${(error as Error).message}`,
        (error as Error).stack,
      );
      throw new HttpException(
        'Failed to fetch cash importation & DMC expenses',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async getImportationCashDetail(
    sourceType: 'PURCHASE_EXPENSE' | 'DMC',
    sourceId: number,
    cashTransactionId?: number,
  ) {
    if (sourceType !== 'PURCHASE_EXPENSE' && sourceType !== 'DMC') {
      throw new BadRequestException("sourceType must be 'PURCHASE_EXPENSE' or 'DMC'");
    }
    const data = await this.repo.findImportationCashDetail(
      sourceType,
      sourceId,
      cashTransactionId,
    );
    if (!data) {
      throw new NotFoundException(`${sourceType} #${sourceId} not found`);
    }
    return {
      success: true,
      message: 'Expense detail fetched successfully',
      data,
    };
  }

  async getCashVoucherDetails(
    sourceType: string,
    sourceId: number,
    cashTransactionId?: number,
  ) {
    if (sourceType !== 'PURCHASE_EXPENSE' && sourceType !== 'DMC') {
      throw new BadRequestException("sourceType must be 'PURCHASE_EXPENSE' or 'DMC'");
    }
    return this.getImportationCashDetail(sourceType, sourceId, cashTransactionId);
  }
}