// src/modules/accounting/general-ledger/controllers/voucher.controller.ts
// Separate controller so the existing GeneralLedgerController is untouched.
import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { VoucherDetailsService } from '../services/voucher-details.service';

@Controller('general-ledger/voucher')
export class VoucherController {
  constructor(private readonly voucherDetailsService: VoucherDetailsService) {}

  @Get(':journalId')
  getVoucherDetails(@Param('journalId', ParseIntPipe) journalId: number) {
    return this.voucherDetailsService.getVoucherDetails(journalId);
  }
}