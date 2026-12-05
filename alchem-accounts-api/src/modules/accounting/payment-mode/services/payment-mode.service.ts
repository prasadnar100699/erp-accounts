import {
  Injectable,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { PaymentModeRepository } from '../repositories/payment-mode.repository';
import { PaymentModeResponseDto } from '../dto/payment-mode-response.dto';
import { CreatePaymentModeDto } from '../dto/create-payment-mode.dto';
import { UpdatePaymentModeDto } from '../dto/update-payment-mode.dto';
import { PaymentMode } from '../../entities/payment-mode.entity';

@Injectable()
export class PaymentModeService {
  constructor(private readonly repository: PaymentModeRepository) {}

  async listPaymentModes(): Promise<PaymentModeResponseDto[]> {
    const modes = await this.repository.findActive();
    return modes.map((mode) => this.toResponseDto(mode));
  }

  async createPaymentMode(dto: CreatePaymentModeDto): Promise<PaymentModeResponseDto> {
    if (dto.ledger_account_id !== undefined) {
      await this.assertLedgerAccountExists(dto.ledger_account_id);
    }

    const created = await this.repository.create({
      name: dto.name,
      description: dto.description,
      ledgerAccountId: dto.ledger_account_id,
      isActive: true,
    });

    return this.toResponseDto(created);
  }

  async updatePaymentMode(
    id: number,
    dto: UpdatePaymentModeDto,
  ): Promise<PaymentModeResponseDto> {
    if (dto.ledger_account_id !== undefined) {
      await this.assertLedgerAccountExists(dto.ledger_account_id);
    }

    const updated = await this.repository.update(id, {
      ...(dto.name !== undefined && { name: dto.name }),
      ...(dto.description !== undefined && { description: dto.description }),
      ...(dto.ledger_account_id !== undefined && {
        ledgerAccountId: dto.ledger_account_id,
      }),
    });

    if (!updated) {
      throw new NotFoundException(`Payment mode ${id} not found`);
    }

    return this.toResponseDto(updated);
  }

  async deactivatePaymentMode(id: number): Promise<void> {
    const deactivated = await this.repository.deactivate(id);
    if (!deactivated) {
      throw new NotFoundException(`Payment mode ${id} not found or already inactive`);
    }
  }

  private async assertLedgerAccountExists(ledgerAccountId: number): Promise<void> {
    const exists = await this.repository.ledgerAccountExists(ledgerAccountId);
    if (!exists) {
      throw new BadRequestException(
        `ledger_account_id ${ledgerAccountId} does not reference a valid Chart of Accounts entry`,
      );
    }
  }

  private toResponseDto(mode: PaymentMode): PaymentModeResponseDto {
    return {
      id: mode.id,
      name: mode.name,
      code: mode.code,
      category: mode.category,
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
      show_in_cashier: mode.showInCashier,
    };
  }
}