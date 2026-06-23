// src/modules/accounting/general-ledger/services/general-ledger.service.ts
import { Injectable, NotFoundException } from '@nestjs/common';
import { GeneralLedgerRepository } from '../repositories/general-ledger.repository';
import { CoaRepository } from '../../coa/repositories/coa.repository';
import { GeneralLedgerQueryDto } from '../dto/general-ledger-query.dto';
import { subDays } from 'date-fns';

@Injectable()
export class GeneralLedgerService {
  constructor(
    private readonly glRepo: GeneralLedgerRepository,
    private readonly coaRepo: CoaRepository,
  ) {}

  async getAccountBalances(accountIdsStr?: string) {
    // Return early if no query parameter is provided
    if (!accountIdsStr) return { balances: {} };

    const ids = accountIdsStr
      .split(',')
      .map((id) => parseInt(id.trim(), 10))
      .filter((id) => !isNaN(id));

    if (ids.length === 0) return { balances: {} };

    // Fetch the accounts context from COA to resolve normal_balance directions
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

    // Handle structural fallbacks for accounts requested but missing GL postings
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

// Returns flat list of accounts along with accurate accounting ledger balances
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

  async getLedgerView(accountId: number, query: GeneralLedgerQueryDto) {
    const account = await this.coaRepo.findOne(accountId);
    if (!account) throw new NotFoundException('Account not found');

    let startDate = query.from;
    let endDate = query.to;

    // ─── TRANSLATED PERIOD LOGIC FROM FASTAPI ───────────────────────────────
    if (!startDate && !endDate) {
        if (query.period === 'last_30') {
        startDate = subDays(new Date(), 30).toISOString().split('T')[0];
        endDate = new Date().toISOString().split('T')[0];
        } else if (query.period === 'last_quarter') {
        startDate = subDays(new Date(), 90).toISOString().split('T')[0];
        endDate = new Date().toISOString().split('T')[0];
        } else {
        // Fallback or fiscal years calculations can be placed here if necessary
        }
    }

    const normalBalance = (account.normal_balance || 'DEBIT').toUpperCase();

    // 1. Compute Base Financial Metrics
    const openingBalance = await this.glRepo.getOpeningBalance(accountId, startDate);

    // Only the date range is forwarded to the repository now.
    // Any other filter fields on `query` (voucher_type, search, reference_type, etc.)
    // are intentionally NOT passed down — those are applied on the frontend
    // against the full result set, not at the DB level.
    const dateOnlyQuery: GeneralLedgerQueryDto = {
      from: startDate,
      to: endDate,
      limit: query.limit,
      offset: query.offset,
    };

    const { entries: dbEntries, totalCount } = await this.glRepo.findLedgerEntries(
        accountId,
        dateOnlyQuery,
        startDate,
        endDate,
    );

    const ledgerEntries: any[] = [];
    let runningBalance = openingBalance;

    // CHECK: Does the database records list already have a definitive opening reference type?
    const hasPhysicalOpeningRow = dbEntries.some(e => e.reference_type === 'OPENING_BALANCE');

    // 2. Only inject structural Opening Balance row if it isn't already coming from the DB
    if (startDate && openingBalance !== 0 && !hasPhysicalOpeningRow) {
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

    // 3. Loop and compile subsequent functional transaction entries
    dbEntries.forEach((e) => {
        const debit = parseFloat(e.debit as any || 0);
        const credit = parseFloat(e.credit as any || 0);

        totalDebit += debit;
        totalCredit += credit;
        runningBalance += (debit - credit);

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
            } else if (['PURCHASE_INVOICE', 'SUPPLIER_INVOICE'].includes(journal.reference_type)) {
                counterAccounts.push('Medicine Purchase');
            }
            } else {
            counterAccounts.push(accName);
            }
        }
        }

        if (counterAccounts.length > 0) {
        particularsValue = Array.from(new Set(counterAccounts)).join(', ');
        } else {
        particularsValue = journal?.description || e.description || 'Opening Balance';
        }

        const voucherTypeVal = journal?.voucher_type || e.reference_type || 'JOURNAL';
        const voucherNo = journal?.voucher_number || journal?.reference_number || (journal ? `JRN-${journal.id}` : e.reference_number || '-');
        const sourceLink = e.reference_type && e.reference_number ? `/${e.reference_type.toLowerCase().replace(/ /g, '-')}/${e.reference_number}` : '';

        ledgerEntries.push({
        id: e.id,
        posting_date: e.posting_date,
        voucher_type: voucherTypeVal,
        voucher_no: voucherNo,
        particulars: particularsValue,
        narration: journal?.description || e.description || '',
        debit,
        credit,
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
        summary: {
        total_debit: totalDebit,
        total_credit: totalCredit,
        net_change: totalDebit - totalCredit,
        net_change_type: this.getDrCrType(totalDebit - totalCredit, normalBalance),
        },
    };
    }

  /**
   * Evaluates numerical raw balance positions with accounting sign logic rules
   * Assets/Expenses: Positive value means DR, Negative means CR
   * Liabilities/Income/Equity: Positive value means CR, Negative means DR
   */
  private getDrCrType(balance: number, normalBalance: string): 'DR' | 'CR' {
    const isAssetOrExpense = ['DEBIT', 'ASSET', 'EXPENSE'].includes(normalBalance.toUpperCase());
    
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