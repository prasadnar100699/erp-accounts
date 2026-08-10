// src/modules/accounting/general-ledger/services/voucher-details.service.ts
import { Injectable, NotFoundException } from '@nestjs/common';
import { VoucherRepository } from '../repositories/voucher.repository';
import { VoucherDetailsResponseDto } from '../dto/voucher-details-response.dto';

@Injectable()
export class VoucherDetailsService {
  constructor(private readonly voucherRepo: VoucherRepository) {}

  async getVoucherDetails(journalId: number): Promise<VoucherDetailsResponseDto> {
    const voucher = await this.voucherRepo.findVoucherDetails(journalId);

    if (!voucher) {
      throw new NotFoundException(`Voucher for journal ${journalId} not found`);
    }

    return voucher;
  }
}