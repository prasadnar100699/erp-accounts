// src/modules/accounting/sync/services/posting-history.service.ts

import {
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import { PostingHistoryRepository } from '../repositories/posting-history.repository';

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
export class PostingHistoryService {
  private readonly logger = new Logger(PostingHistoryService.name);

  constructor(
    private readonly postingHistoryRepository: PostingHistoryRepository,
  ) {}

  /**
   * ============================================================
   * LIST ALL POSTED SALES & PURCHASE VOUCHERS
   * ============================================================
   */

  public async getPostingHistory(query: PostingHistoryQuery) {
    this.logger.log(
      `Loading posting history (skip=${query.skip ?? 0}, limit=${query.limit ?? 20})`,
    );

    const skip = Number(query.skip ?? 0);
    const limit = Number(query.limit ?? 20);

    const result =
      await this.postingHistoryRepository.getPostingHistory({
        ...query,
        skip,
        limit,
      });

    return {
      success: true,
      total: result.total,
      skip,
      limit,
      rows: result.rows,
    };
  }

  /**
   * ============================================================
   * GET COMPLETE POSTING DETAILS
   * ============================================================
   */

  public async getPostingDetails(journalId: number) {
    this.logger.log(
      `Loading posting details for Journal Entry ${journalId}`,
    );

    const header =
      await this.postingHistoryRepository.getJournalHeader(
        journalId,
      );

    if (!header) {
      throw new NotFoundException(
        `Journal Entry ${journalId} not found.`,
      );
    }

    const journalLines =
      await this.postingHistoryRepository.getJournalLines(
        journalId,
      );

    const ledgerEntries =
      await this.postingHistoryRepository.getLedgerEntries(
        journalId,
      );

    const totalDebit = ledgerEntries.reduce(
      (sum, row) => sum + Number(row.debit ?? 0),
      0,
    );

    const totalCredit = ledgerEntries.reduce(
      (sum, row) => sum + Number(row.credit ?? 0),
      0,
    );

    return {
      success: true,

      header,

      journalLines,

      ledgerEntries,

      totals: {
        totalDebit,

        totalCredit,

        balanced:
          Math.abs(totalDebit - totalCredit) < 0.001,

        lineCount: journalLines.length,

        ledgerCount: ledgerEntries.length,
      },
    };
  }

  /**
   * ============================================================
   * SUMMARY
   * ============================================================
   */

  public async getPostingSummary() {
    this.logger.debug(
      'Loading posting summary statistics...',
    );

    return this.postingHistoryRepository.getPostingSummary();
  }

  /**
   * ============================================================
   * SINGLE VOUCHER
   * ============================================================
   */

  public async getVoucher(
    voucherNumber: string,
  ) {
    this.logger.debug(
      `Loading voucher ${voucherNumber}`,
    );

    const voucher =
      await this.postingHistoryRepository.getVoucher(
        voucherNumber,
      );

    if (!voucher) {
      throw new NotFoundException(
        `Voucher ${voucherNumber} not found.`,
      );
    }

    return voucher;
  }

  /**
   * ============================================================
   * SEARCH BY REFERENCE
   * ============================================================
   */

  public async getReferenceHistory(
    referenceType: string,
    referenceId: number,
  ) {
    this.logger.debug(
      `Loading posting history for ${referenceType}:${referenceId}`,
    );

    return this.postingHistoryRepository.getReferenceHistory(
      referenceType,
      referenceId,
    );
  }

  public async getPostedTodayCount(): Promise<number> {
    return this.postingHistoryRepository.getPostedTodayCount();
  }

  public async getFailedCount(): Promise<number> {
    return this.postingHistoryRepository.getFailedCount();
  }
}