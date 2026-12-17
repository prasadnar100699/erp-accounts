import { DailyCashReportRepository } from './daily-cash-report.repository';

describe('DailyCashReportRepository', () => {
  it('loads receipt allocations from the AR receipt allocation table', async () => {
    const accountsDs = {
      query: jest.fn().mockResolvedValue([
        { receipt_id: 4, invoice_no: 'INV-004', amount: '25.00' },
      ]),
    };
    const repository = new DailyCashReportRepository(accountsDs as any, {} as any, {} as any, {} as any);

    await expect(repository.receiptAllocations([4])).resolves.toEqual([
      { receipt_id: 4, invoice_no: 'INV-004', amount: 25 },
    ]);

    expect(accountsDs.query).toHaveBeenCalledWith(
      expect.stringContaining('FROM ar_receipt_allocation a'),
      [4],
    );
  });

  it('loads employee expense payments only through posted payment and journal links', async () => {
    const accountsDs = {
      query: jest.fn().mockResolvedValue([{
        id: 9,
        source_type: 'EMPLOYEE_CLAIM',
        direction: 'OUT',
        source_id: 113,
        amount: '200.00',
        ledger_account_id: 60,
        journal_entry_id: 58,
        journal_balanced: 0,
      }]),
    };
    const repository = new DailyCashReportRepository(accountsDs as any, {} as any, {} as any, {} as any);

    const rows = await repository.employeeExpensePayments('2026-12-01', '2026-12-31', 4);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      source_type: 'EMPLOYEE_CLAIM',
      source_id: 113,
      amount: 200,
      ledger_account_id: 60,
      journal_entry_id: 58,
      journal_balanced: false,
    });
    const [sql, params] = accountsDs.query.mock.calls[0];
    expect(sql).toContain('FROM employee_expense_payments p');
    expect(sql).toContain('INNER JOIN employee_expense_accounting ea');
    expect(sql).toContain('INNER JOIN journal_entries je');
    expect(sql).toContain('FROM journal_lines');
    expect(sql).toContain('LEFT JOIN chart_of_accounts coa');
    expect(sql).toContain("UPPER(TRIM(p.payment_status)) = 'PAID'");
    expect(sql).toContain('p.is_posted = 1');
    expect(params).toEqual([4, '2026-12-01', '2026-12-31']);
  });
  it('uses approved claim line amounts when present and falls back when approved amount is zero', async () => {
    const hrmsDs = {
      query: jest.fn().mockResolvedValue([{
        source_id: 113,
        expense_name: 'Solar Pannel Renew',
        expense_master_id: 44,
        line_amount: '125.00',
      }]),
    };
    const repository = new DailyCashReportRepository({ query: jest.fn() } as any, {} as any, {} as any, hrmsDs as any);

    await expect(repository.hrmsExpenseMasterBreakdown('CLAIM', [113])).resolves.toEqual([
      { sourceId: 113, expenseMasterId: 44, expenseName: 'Solar Pannel Renew', lineAmount: 125 },
    ]);

    const [sql, params] = hrmsDs.query.mock.calls[0];
    expect(sql).toContain('COALESCE(NULLIF(li.approved_amount_bif, 0), li.amount_bif, 0)');
    expect(sql).not.toContain('li.expense_category');
    expect(params).toEqual([113]);
  });

});
