import { PostingService } from './posting.service';
import { JournalEntry } from '../../entities/journal-entry.entity';

describe('PostingService posted timestamp', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('uses the journal date for GL and the current time for posted_at', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-16T08:30:45.000Z'));

    const journal = {
      id: 66,
      date: '2026-12-16',
      is_posted: false,
      reference_type: 'PURCHASE_INVOICE',
      reference_id: 45356345,
      voucher_number: 'PUR-20261216-001',
      company_id: 1,
      branch_id: 0,
      currency: 'BIF',
      exchange_rate: 1,
      fiscal_period_id: 1,
      description: 'Purchase invoice',
    };
    const journalRepo = {
      findOne: jest.fn().mockResolvedValue(journal),
      save: jest.fn().mockImplementation(async (value) => value),
    };
    const lineRepo = {
      find: jest.fn().mockResolvedValue([
        { id: 1, account_id: 10, debit: 100, credit: 0, line_description: 'Expense' },
        { id: 2, account_id: 11, debit: 0, credit: 100, line_description: 'Payable' },
      ]),
    };
    const coaRepo = {
      findOne: jest.fn().mockResolvedValue({ allow_posting: true }),
    };
    const glEntries: any[] = [];
    const glRepo = {
      create: jest.fn().mockImplementation((value) => value),
      save: jest.fn().mockImplementation(async (value) => {
        glEntries.push(value);
        return value;
      }),
    };
    const manager = {
      getRepository: jest.fn((entity) => {
        if (entity === JournalEntry) return journalRepo;
        if (entity.name === 'JournalLine') return lineRepo;
        if (entity.name === 'ChartOfAccount') return coaRepo;
        return glRepo;
      }),
    };
    const service = new PostingService({} as any, {} as any);

    const result = await service.postJournalWithManager(66, manager as any, 7);

    expect(glEntries).toHaveLength(2);
    expect(glEntries[0].posting_date).toEqual(new Date('2026-12-16T12:00:00.000Z'));
    expect(glEntries[1].posting_date).toEqual(new Date('2026-12-16T12:00:00.000Z'));
    expect(journal.posted_at).toEqual(new Date('2026-12-16T08:30:45.000Z'));
    expect(result.posted_at).toBe('2026-12-16T08:30:45.000Z');
  });
});
