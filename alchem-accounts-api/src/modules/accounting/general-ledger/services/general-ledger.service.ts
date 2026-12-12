// src/modules/accounting/general-ledger/services/general-ledger.service.ts
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { GeneralLedgerRepository } from '../repositories/general-ledger.repository';
import { CoaRepository } from '../../coa/repositories/coa.repository';
import { FiscalPeriodRepository } from '../../fiscal-period/repositories/fiscal-period.repository';
import { GeneralLedgerQueryDto } from '../dto/general-ledger-query.dto';
import { addDaysToDateOnly } from '../../../../common/date/date-only.util';
import { getBusinessToday } from '../../../../common/date/business-date.util';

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

  async getLedgerView(accountId: number, query: GeneralLedgerQueryDto) {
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
      entries: ledgerEntries,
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

  private hasNarrowingFilters(query: GeneralLedgerQueryDto): boolean {
    return !!(
      (query.voucherTypes && query.voucherTypes.length > 0) ||
      query.currency ||
      query.foreign_only ||
      query.min_amount != null ||
      query.max_amount != null ||
      query.search ||
      query.narration ||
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
