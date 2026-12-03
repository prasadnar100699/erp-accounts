import { DailyCashReportRepository } from './daily-cash-report.repository';

describe('DailyCashReportRepository', () => {
  it('loads receipt allocations from the AR receipt allocation table', async () => {
    const accountsDs = {
      query: jest.fn().mockResolvedValue([
        { receipt_id: 4, invoice_no: 'INV-004', amount: '25.00' },
      ]),
    };
    const repository = new DailyCashReportRepository(accountsDs as any, {} as any, {} as any);

    await expect(repository.receiptAllocations([4])).resolves.toEqual([
      { receipt_id: 4, invoice_no: 'INV-004', amount: 25 },
    ]);

    expect(accountsDs.query).toHaveBeenCalledWith(
      expect.stringContaining('FROM ar_receipt_allocation a'),
      [4],
    );
  });
});
