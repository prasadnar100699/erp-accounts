import { Injectable } from '@nestjs/common';

import { PaymentModeRepository } from '../repositories/payment-mode.repository';
import { PaymentModeResponseDto } from '../dto/payment-mode-response.dto';

@Injectable()
export class PaymentModeService {
  constructor(
    private readonly repository: PaymentModeRepository,
  ) {}

  async listPaymentModes(): Promise<PaymentModeResponseDto[]> {
    const modes = await this.repository.findActive();

    return modes.map((mode) => ({
      id: mode.id,
      name: mode.name,
      description: mode.description,
      ledger_account_id: mode.ledgerAccountId,

      ledger_account: mode.ledgerAccount
        ? {
            id: mode.ledgerAccount.id,
            code: mode.ledgerAccount.code,
            name: mode.ledgerAccount.name,
            full_name: `${mode.ledgerAccount.code} - ${mode.ledgerAccount.name}`,
          }
        : null,

      is_active: mode.isActive,
    }));
  }
}