// src/modules/accounting/cashier/services/cash-voucher.service.ts
import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { fetchUserNames } from '../../../../common/utils/user-key.util';
import {
  CashStatus,
  CashVoucherItemDto,
  CashVoucherListResponseDto,
  CashVoucherQueryDto,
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
   * Sources: SI_EXPENSE, PURCHASE_EXPENSE, DMC (+ PAYROLL when available).
   */
  async getCashPayments(
    query: CashVoucherQueryDto,
  ): Promise<CashVoucherListResponseDto> {
    try {
      const [si, pe, dmc] = await Promise.all([
        this.repo.findSiExpensePaymentRows(query.companyKey),
        this.repo.findPurchaseExpensePaymentRows(query.companyKey),
        this.repo.findDmcPaymentRows(query.companyKey),
      ]);

      let rows = [...si, ...pe, ...dmc];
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
}