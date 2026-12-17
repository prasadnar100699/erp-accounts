// src/modules/accounting/general-ledger/services/general-ledger.service.ts
import { BadRequestException, Injectable, NotFoundException, InternalServerErrorException } from '@nestjs/common';
import { GeneralLedgerRepository } from '../repositories/general-ledger.repository';
import { CoaRepository } from '../../coa/repositories/coa.repository';
import { FiscalPeriodRepository } from '../../fiscal-period/repositories/fiscal-period.repository';
import { GeneralLedgerQueryDto } from '../dto/general-ledger-query.dto';
import { addDaysToDateOnly } from '../../../../common/date/date-only.util';
import { getBusinessToday } from '../../../../common/date/business-date.util';
import * as XLSX from 'xlsx';

@Injectable()
export class GeneralLedgerService {
  constructor(
    private readonly glRepo: GeneralLedgerRepository,
    private readonly coaRepo: CoaRepository,
    private readonly fiscalPeriodRepo: FiscalPeriodRepository,
  ) {}

  async getAccountBalances(accountIdsStr?: string) {
    if (!accountIdsStr) return { balances: {} };

    const ids = accountIdsStr
      .split(',')
      .map((id) => parseInt(id.trim(), 10))
      .filter((id) => !isNaN(id));

    if (ids.length === 0) return { balances: {} };

    const accounts = await this.coaRepo.findAll();
    const accountMap = new Map(accounts.map((a) => [a.id, a]));

    const rawBalances = await this.glRepo.getBalancesByAccountIds(ids);
    const result: Record<string, { balance: number; balance_type: 'DR' | 'CR' }> = {};

    rawBalances.forEach((row) => {
      const acc = accountMap.get(row.accountId);
      const normalBal = (acc?.normal_balance || 'DEBIT').toUpperCase();

      result[row.accountId.toString()] = {
        balance: Math.abs(row.balance || 0),
        balance_type: this.getDrCrType(row.balance || 0, normalBal),
      };
    });

    ids.forEach((id) => {
      if (!result[id.toString()]) {
        const acc = accountMap.get(id);
        const normalBal = (acc?.normal_balance || 'DEBIT').toUpperCase();
        result[id.toString()] = {
          balance: 0.0,
          balance_type: normalBal === 'CREDIT' ? 'CR' : 'DR',
        };
      }
    });

    return { balances: result };
  }

  async getFlatCoaWithBalances(isActive: boolean, fiscalPeriodId?: number) {
    const accounts = await this.coaRepo.findAll();
    const rawBalances = await this.glRepo.getRawBalancesByPeriod(fiscalPeriodId);

    const balanceMap = new Map<number, number>();
    rawBalances.forEach((row) => balanceMap.set(row.accountId, row.balance || 0));

    return {
      data: accounts
        .filter((a) => (isActive !== undefined ? a.is_active === isActive : true))
        .map((a) => {
          const rawBal = balanceMap.get(a.id) || 0.0;
          const normalBal = (a.normal_balance || 'DEBIT').toUpperCase();

          return {
            id: a.id,
            code: a.code,
            name: a.name,
            type: a.account_type,
            currency: a.currency,
            allow_posting: a.allow_posting,
            is_group: a.is_group,
            balance: Math.abs(rawBal),
            balance_type: this.getDrCrType(rawBal, normalBal),
          };
        }),
      count: accounts.length,
      timestamp: new Date().toISOString(),
    };
  }

  async getCurrentFiscalPeriod() {
    const fiscalPeriod = await this.fiscalPeriodRepo.getCurrentFiscalPeriod();

    if (!fiscalPeriod) {
      throw new BadRequestException('No active fiscal period configured');
    }

    return fiscalPeriod;
  }

  async getLedgerView(accountId: number, query: GeneralLedgerQueryDto, fetchAll = false) {
    const account = await this.coaRepo.findOne(accountId);
    if (!account) throw new NotFoundException('Account not found');

    let startDate = query.from;
    let endDate = query.to;

    if (!startDate && !endDate) {
      const today = getBusinessToday();
      if (query.period === 'last_30') {
        startDate = addDaysToDateOnly(today, -30);
        endDate = today;
      } else if (query.period === 'last_quarter') {
        startDate = addDaysToDateOnly(today, -90);
        endDate = today;
      }
    }

    const normalBalance = (account.normal_balance || 'DEBIT').toUpperCase();

    // Opening balance is always the TRUE account opening balance as of
    // `startDate` — it is NOT affected by voucher-type/currency/amount
    // filters (matches Tally: "Opening Balance" never reacts to filters).
    const openingBalance = await this.glRepo.getOpeningBalance(accountId, startDate);

    // All other filters (voucher type, currency, amount range, narration,
    // search, entry side, voucher-no range, sort order) ARE applied here,
    // server-side, against the actual entry query.
    const { entries: dbEntries, totalCount } = await this.glRepo.findLedgerEntries(
      accountId,
      query,
      startDate,
      endDate,
      fetchAll,
    );

    // Currency dropdown options should reflect the date range only, so it
    // doesn't collapse to nothing once the user has already filtered by
    // voucher type / currency.
    const availableCurrencies = await this.glRepo.getDistinctCurrencies(
      accountId,
      startDate,
      endDate,
    );

    const ledgerEntries: any[] = [];
    let runningBalance = openingBalance;

    const hasPhysicalOpeningRow = dbEntries.some(
      (e) => e.reference_type === 'OPENING_BALANCE',
    );

    const showOpeningRow =
      startDate &&
      openingBalance !== 0 &&
      !hasPhysicalOpeningRow &&
      // Don't inject a synthetic opening row if the user has filtered down
      // to specific voucher types / currency / debit-only etc. — Tally
      // hides "Opening Balance" once you're looking at a filtered subset.
      !this.hasNarrowingFilters(query);

    if (showOpeningRow) {
      const opDebit = openingBalance > 0 ? Math.abs(openingBalance) : 0;
      const opCredit = openingBalance < 0 ? Math.abs(openingBalance) : 0;

      ledgerEntries.push({
        id: 0,
        posting_date: startDate,
        voucher_type: '',
        voucher_no: '',
        particulars: 'Opening Balance',
        narration: '',
        debit: opDebit,
        credit: opCredit,
        foreign_currency: null,
        foreign_amount: null,
        exchange_rate: null,
        balance: Math.abs(openingBalance),
        balance_type: this.getDrCrType(openingBalance, normalBalance),
        posted_by_username: '',
        source_link: '',
        journal_id: null,
        voucher_number: '',
        reference_type: 'OPENING_BALANCE',
      });
    }

    let totalDebit = 0;
    let totalCredit = 0;

    dbEntries.forEach((e) => {
      const debit = parseFloat((e.debit as any) || 0);
      const credit = parseFloat((e.credit as any) || 0);

      totalDebit += debit;
      totalCredit += credit;
      runningBalance += debit - credit;

      const journal = e.journalEntry;
      let particularsValue = '';
      const counterAccounts: string[] = [];

      if (journal && journal.lines) {
        for (const line of journal.lines) {
          if (!line || line.account_id === accountId || !line.account) continue;
          const accName = (line.account.name || '').trim();
          const lowerName = accName.toLowerCase();

          if (['stock-in-hand', 'stock in hand', 'inventory'].includes(lowerName)) {
            if (journal.reference_type === 'SALES_INVOICE') {
              counterAccounts.push('Sales');
            } else if (
              ['PURCHASE_INVOICE', 'SUPPLIER_INVOICE'].includes(journal.reference_type)
            ) {
              counterAccounts.push('Medicine Purchase');
            }
          } else {
            counterAccounts.push(accName);
          }
        }
      }

      particularsValue =
        counterAccounts.length > 0
          ? Array.from(new Set(counterAccounts)).join(', ')
          : journal?.description || e.description || 'Opening Balance';

      const voucherTypeVal = journal?.voucher_type || e.reference_type || 'JOURNAL';
      const voucherNo =
        journal?.voucher_number ||
        journal?.reference_number ||
        (journal ? `JRN-${journal.id}` : e.reference_number || '-');
      const sourceLink =
        e.reference_type && e.reference_number
          ? `/${e.reference_type.toLowerCase().replace(/ /g, '-')}/${e.reference_number}`
          : '';

      ledgerEntries.push({
        id: e.id,
        posting_date: e.posting_date,
        voucher_type: voucherTypeVal,
        voucher_no: voucherNo,
        particulars: particularsValue,
        narration: journal?.description || e.description || '',
        debit,
        credit,
        foreign_currency: e.foreign_currency ?? null,
        foreign_amount:
          e.foreign_amount != null ? Number(e.foreign_amount) : null,
        exchange_rate:
          e.exchange_rate != null ? Number(e.exchange_rate) : null,
        balance: Math.abs(runningBalance),
        balance_type: this.getDrCrType(runningBalance, normalBalance),
        posted_by_username: 'admin',
        source_link: sourceLink,
        journal_id: e.journal_entry_id,
        voucher_number: voucherNo,
        reference_type: e.reference_type,
      });
    });

    const displayEntries = query.sort_order === 'DESC'
      ? [
          ...ledgerEntries.filter((entry) => entry.reference_type !== 'OPENING_BALANCE').reverse(),
          ...ledgerEntries.filter((entry) => entry.reference_type === 'OPENING_BALANCE'),
        ]
      : ledgerEntries;

    return {
      account_id: account.id,
      account_code: account.code,
      account_name: account.name,
      currency: account.currency || 'INR',
      account_type: account.account_type,
      normal_balance: normalBalance,
      opening_balance: Math.abs(openingBalance),
      opening_balance_type: this.getDrCrType(openingBalance, normalBalance),
      closing_balance: Math.abs(runningBalance),
      closing_balance_type: this.getDrCrType(runningBalance, normalBalance),
      total_count: totalCount + (ledgerEntries.length > dbEntries.length ? 1 : 0),
      // Exclude a persisted opening-balance row from the transaction count;
      // the print view renders one normalized opening row separately.
      transaction_count: totalCount - (hasPhysicalOpeningRow ? 1 : 0),
      show_opening_balance: Boolean(showOpeningRow || hasPhysicalOpeningRow),
      entries: displayEntries,
      available_currencies: availableCurrencies,
      summary: {
        total_debit: totalDebit,
        total_credit: totalCredit,
        net_change: totalDebit - totalCredit,
        net_change_type: this.getDrCrType(
          totalDebit - totalCredit,
          normalBalance,
        ),
      },
    };
  }

  async getLedgerPrintData(accountId: number, query: GeneralLedgerQueryDto) {
    const data = await this.getLedgerView(accountId, query, true);
    const returnedTransactions = (data.entries || []).filter(
      (entry) => entry.reference_type !== 'OPENING_BALANCE',
    ).length;

    // Printing must never silently produce a partial report. `fetchAll=true`
    // bypasses the interactive safety limit; this guard protects against any
    // future repository/query regression that returns fewer rows than counted.
    if (returnedTransactions !== data.transaction_count) {
      throw new InternalServerErrorException(
        `Incomplete General Ledger print data: expected ${data.transaction_count} transactions, received ${returnedTransactions}.`,
      );
    }

    return {
      ...data,
      returned_transaction_count: returnedTransactions,
      is_complete: true,
    };
  }

  async exportLedgerToExcel(accountId: number, query: GeneralLedgerQueryDto) {
    const data = await this.getLedgerView(accountId, query, true);
    const currency = data.currency || 'INR';
    const rows: (string | number | null)[][] = [
      ['GENERAL LEDGER'],
      [`${data.account_code} - ${data.account_name}`],
      ['Account Type', data.account_type || ''],
      ['Currency', currency],
      ['From', query.from || ''],
      ['To', query.to || ''],
      ['Voucher Types', (query.voucherTypes || []).join(', ') || 'All'],
      ['Search', query.search || ''],
      ['Narration Filter', query.narration || ''],
      ['Amount Range', `${query.min_amount ?? '—'} to ${query.max_amount ?? '—'}`],
      ['Currency Filter', query.currency || 'All'],
      ['Entry Side', query.entry_side || 'ALL'],
      ['Voucher No Range', `${query.voucher_no_from || '—'} to ${query.voucher_no_to || '—'}`],
      ['Foreign Currency Only', query.foreign_only ? 'Yes' : 'No'],
      ['Exclude Zero Entries', query.exclude_zero ? 'Yes' : 'No'],
      ['Sort Order', query.sort_order || 'ASC'],
      ['Fiscal Period ID', query.fiscal_period_id ?? ''],
      [],
      ['Opening Balance', data.opening_balance, data.opening_balance_type],
      [],
      ['Date', 'Particulars', 'Narration', 'Voucher Type', 'Voucher No', 'Foreign Amount', 'FC', 'Exchange Rate', 'Debit', 'Credit', 'Running Balance', 'Balance Type'],
    ];

    const openingDebit = data.opening_balance_type === 'DR' ? Number(data.opening_balance) || 0 : 0;
    const openingCredit = data.opening_balance_type === 'CR' ? Number(data.opening_balance) || 0 : 0;
    rows.push([query.from || '', 'Opening Balance', '', '', '', '', '', '', openingDebit, openingCredit, Number(data.opening_balance) || 0, data.opening_balance_type]);

    for (const entry of (data.entries || []).filter((row) => row.reference_type !== 'OPENING_BALANCE')) {
      rows.push([
        entry.posting_date
          ? new Date(entry.posting_date).toISOString().slice(0, 10)
          : '',
        entry.particulars || '',
        entry.narration || '',
        entry.voucher_type || '',
        entry.voucher_no || '',
        entry.foreign_amount == null ? '' : Number(entry.foreign_amount),
        entry.foreign_currency || '',
        entry.exchange_rate == null ? '' : Number(entry.exchange_rate),
        Number(entry.debit) || 0,
        Number(entry.credit) || 0,
        Number(entry.balance) || 0,
        entry.balance_type || '',
      ]);
    }

    rows.push([]);
    rows.push(['PERIOD TOTALS', '', '', '', '', '', '', '', data.summary?.total_debit || 0, data.summary?.total_credit || 0]);
    rows.push(['CLOSING BALANCE', data.closing_balance, data.closing_balance_type]);
    rows.push(['Transaction Count', data.transaction_count ?? data.total_count]);

    const worksheet = XLSX.utils.aoa_to_sheet(rows);
    worksheet['!cols'] = [
      { wch: 13 }, { wch: 34 }, { wch: 42 }, { wch: 18 }, { wch: 22 },
      { wch: 16 }, { wch: 10 }, { wch: 15 }, { wch: 18 }, { wch: 18 },
      { wch: 20 }, { wch: 14 },
    ];
    worksheet['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 11 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 11 } },
    ];
    worksheet['!autofilter'] = { ref: `A21:L${Math.max(21, rows.length - 4)}` };

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'General Ledger');
    workbook.Props = {
      Title: `General Ledger - ${data.account_code} ${data.account_name}`,
      Subject: 'Filtered General Ledger Report',
      Author: 'Alchem Accounts',
      CreatedDate: new Date(),
    };

    const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
    const safeCode = String(data.account_code || accountId).replace(/[^a-zA-Z0-9_-]/g, '_');
    return {
      buffer,
      fileName: `General_Ledger_${safeCode}_${new Date().toISOString().slice(0, 10)}.xlsx`,
    };
  }

  private hasNarrowingFilters(query: GeneralLedgerQueryDto): boolean {
    return !!(
      (query.voucherTypes && query.voucherTypes.length > 0) ||
      query.currency ||
      query.foreign_only ||
      query.min_amount != null ||
      query.max_amount != null ||
      query.search ||
      query.narration ||
      query.invoice ||
      query.voucher_no_from ||
      query.voucher_no_to ||
      (query.entry_side && query.entry_side !== 'ALL') ||
      query.exclude_zero
    );
  }

  private getDrCrType(balance: number, normalBalance: string): 'DR' | 'CR' {
    const isAssetOrExpense = ['DEBIT', 'ASSET', 'EXPENSE'].includes(
      normalBalance.toUpperCase(),
    );

    if (balance === 0) {
      return isAssetOrExpense ? 'DR' : 'CR';
    }

    if (isAssetOrExpense) {
      return balance > 0 ? 'DR' : 'CR';
    } else {
      return balance > 0 ? 'CR' : 'DR';
    }
  }
}
