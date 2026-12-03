import { BadRequestException, ConflictException } from '@nestjs/common';
import { PaymentModeRulesService } from './payment-mode-rules.service';

describe('PaymentModeRulesService', () => {
  it('rejects CHEQUE for cash clients', () => {
    const ds = { query: jest.fn() };
    const service = new PaymentModeRulesService(ds as any);

    expect(() =>
      service.assertAllowed(
        {
          id: 3,
          code: 'CHEQUE',
          name: 'Cheque',
          category: 'CHEQUE',
          autoPost: false,
          allowCashClient: false,
          allowCreditClient: true,
          showInCashier: true,
          ledgerAccountId: null,
        },
        'CASH',
      ),
    ).toThrow(BadRequestException);
  });

  it('rejects duplicate cheque references', async () => {
    const ds = { query: jest.fn().mockResolvedValue([{ receipt_id: 7 }]) };
    const service = new PaymentModeRulesService(ds as any);

    await expect(
      service.assertReferenceUnused(
        {
          id: 3,
          code: 'CHEQUE',
          name: 'Cheque',
          category: 'CHEQUE',
          autoPost: false,
          allowCashClient: false,
          allowCreditClient: true,
          showInCashier: true,
          ledgerAccountId: null,
        },
        'CH-001',
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});
