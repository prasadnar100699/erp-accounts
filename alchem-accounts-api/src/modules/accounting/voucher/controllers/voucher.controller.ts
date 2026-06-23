// src/modules/accounting/voucher/controllers/voucher.controller.ts
import { Controller, Get, Query, Patch, Param, Body, ParseIntPipe } from '@nestjs/common';
import { VoucherService } from '../services/voucher.service';
import { VoucherQueryDto } from '../dto/voucher-query.dto';
import { UpdateVoucherDto } from '../dto/update-voucher.dto';

@Controller('journals')
export class VoucherController {
  constructor(
    private readonly voucherService: VoucherService,
  ) {}

    @Get()
    async getJournals(
        @Query() query: VoucherQueryDto,
    ) {
        return this.voucherService.getJournals(query);
    }

    @Patch(':journal_id')
    async updateManualJournal(
    @Param('journal_id', ParseIntPipe) journalId: number,
    @Body() payload: UpdateVoucherDto,
    ) {
    return this.voucherService.updateManualJournal(journalId, payload);
    }

    @Get(':journal_id')
    async getJournalDetail(
    @Param('journal_id', ParseIntPipe) journalId: number,
    ) {
    return this.voucherService.getJournalDetail(journalId);
    }
}