import { BadRequestException } from '@nestjs/common';
import {
  PostingEngineService,
  UnbalancedJournalException,
} from './posting-engine.service';

describe('PostingEngineService balance guard', () => {
  it('rejects an unbalanced journal before persistence', async () => {
    const queryRunner = {
      connect: jest.fn(),
      startTransaction: jest.fn(),
      rollbackTransaction: jest.fn(),
      commitTransaction: jest.fn(),
      release: jest.fn(),
    };
    const dataSource = {
      createQueryRunner: jest.fn().mockReturnValue(queryRunner),
    };
    const eventRepository = { exists: jest.fn().mockResolvedValue(true) };
    const journalBuilder = {
      buildDraftJournal: jest.fn().mockResolvedValue({
        journal: { id: null, voucher_number: 'T-1' },
        lines: [],
        totalDebit: 100,
        totalCredit: 90,
      }),
    };
    const saveJournal = jest.fn();
    const service = new PostingEngineService(
      dataSource as any,
      eventRepository as any,
      journalBuilder as any,
      { postJournalWithManager: jest.fn() } as any,
      {} as any,
      {} as any,
      {} as any,
    );
    service.saveJournal = saveJournal as any;
    service.validateDuplicate = jest.fn().mockResolvedValue(null) as any;

    await expect(
      service.post('CUSTOMER_PAYMENT', { reference_id: 1, reference_no: 'R-1' }),
    ).rejects.toBeInstanceOf(UnbalancedJournalException);
    expect(saveJournal).not.toHaveBeenCalled();
  });

  it('uses BadRequestException-compatible unbalanced journal errors', () => {
    const error = new UnbalancedJournalException(100, 90);
    expect(error).toBeInstanceOf(BadRequestException);
  });
});
