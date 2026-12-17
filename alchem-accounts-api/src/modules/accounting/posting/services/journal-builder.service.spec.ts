import { JournalBuilderService } from './journal-builder.service';

describe('JournalBuilderService posting date', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('uses the business date for purchase invoices instead of source dates', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-16T08:30:00.000Z'));

    const generateVoucherNumber = jest.fn().mockResolvedValue('PUR-20261216-001');
    const service = new JournalBuilderService(
      {} as any,
      { findByEventCode: jest.fn().mockResolvedValue({ eventName: 'Purchase Invoice' }) } as any,
      { getMappings: jest.fn().mockResolvedValue([{}]) } as any,
      { resolveAmount: jest.fn().mockResolvedValue(100) } as any,
      { resolveAccount: jest.fn().mockResolvedValue({ id: 1 }) } as any,
      { generateVoucherNumber } as any,
      { getDefaultCurrency: jest.fn().mockResolvedValue('BIF') } as any,
    );

    const result = await service.buildDraftJournal(
      'purchase_invoice',
      {
        reference_id: 1,
        reference_no: '45356345',
        invoice_date: '2026-12-14',
        posting_date: '2026-12-15',
        fiscal_period_id: 1,
      },
      {} as any,
    );

    expect(result.journal.date).toBe('2026-12-16');
    expect(generateVoucherNumber).toHaveBeenCalledWith(
      'PURCHASE',
      '2026-12-16',
      expect.anything(),
    );
  });

  it('keeps the existing source-date fallback for other events', async () => {
    const service = new JournalBuilderService(
      {} as any,
      { findByEventCode: jest.fn().mockResolvedValue({ eventName: 'Supplier Invoice' }) } as any,
      { getMappings: jest.fn().mockResolvedValue([{}]) } as any,
      { resolveAmount: jest.fn().mockResolvedValue(100) } as any,
      { resolveAccount: jest.fn().mockResolvedValue({ id: 1 }) } as any,
      { generateVoucherNumber: jest.fn().mockResolvedValue('SUP-20261214-001') } as any,
      { getDefaultCurrency: jest.fn().mockResolvedValue('BIF') } as any,
    );

    const result = await service.buildDraftJournal(
      'SUPPLIER_INVOICE',
      {
        reference_id: 1,
        reference_no: 'SUP-1',
        invoice_date: '2026-12-14',
        fiscal_period_id: 1,
      },
      {} as any,
    );

    expect(result.journal.date).toBe('2026-12-14');
  });
});
