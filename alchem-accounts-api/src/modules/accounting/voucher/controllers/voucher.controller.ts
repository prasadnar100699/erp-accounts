// src/modules/accounting/voucher/controllers/voucher.controller.ts
import { Controller, Get, Delete, Query, Patch, Param, Body, ParseIntPipe, Post, UsePipes, ValidationPipe } from '@nestjs/common';
import { VoucherService } from '../services/voucher.service';
import { VoucherQueryDto } from '../dto/voucher-query.dto';
import { UpdateVoucherDto } from '../dto/update-voucher.dto';
import { CreateReceiptVoucherDto } from '../dto/create-receipt-voucher.dto';
import { CreatePaymentVoucherDto } from '../dto/create-payment-voucher.dto';
import { CreateContraVoucherDto } from '../dto/create-contra-voucher.dto';
import { CreateJournalVoucherDto } from '../dto/create-journal-voucher.dto';
import { PostVoucherDto } from '../dto/post-voucher.dto';
import { VoucherPrintService } from '../services/voucher-print.service';


@Controller('journals')
export class VoucherController {
  constructor(
    private readonly voucherService: VoucherService,
    private readonly voucherPrintService: VoucherPrintService,
  ) {}

  @Get()
  async getJournals(@Query() query: VoucherQueryDto) {
    return this.voucherService.getJournals(query);
  }

  @Get(':journal_id')
  async getJournalDetail(@Param('journal_id', ParseIntPipe) journalId: number) {
    return this.voucherService.getJournalDetail(journalId);
  }

  @Patch(':journal_id')
  async updateManualJournal(
    @Param('journal_id', ParseIntPipe) journalId: number,
    @Body() payload: UpdateVoucherDto,
  ) {
    return this.voucherService.updateManualJournal(journalId, payload);
  }

  // ✅ Disable validation for this endpoint
  @Post('vouchers/receipt')
  @UsePipes(new ValidationPipe({ 
    whitelist: true, 
    forbidNonWhitelisted: false, 
    transform: true 
  }))
  async createReceipt(@Body() payload: CreateReceiptVoucherDto) {
    return this.voucherService.createReceipt(payload);
  }

  @Post('vouchers/payment')
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: false, transform: true }))
  async createPayment(@Body() payload: CreatePaymentVoucherDto) {
    return this.voucherService.createPayment(payload);
  }

  @Post('vouchers/contra')
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: false, transform: true }))
  async createContra(@Body() payload: CreateContraVoucherDto) {
    return this.voucherService.createContra(payload);
  }

  @Post('vouchers/manual')
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: false, transform: true }))
  async createManualJournal(@Body() payload: CreateJournalVoucherDto) {
    return this.voucherService.createManualJournal(payload);
  }

  @Post('vouchers/:voucher_number/post')
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: false, transform: true }))
  async postVoucher(
    @Param('voucher_number') voucherNumber: string,
    @Body() payload: PostVoucherDto,
  ) {
    return this.voucherService.postVoucher(voucherNumber, payload);
  }

  @Delete('delete/:journal_id')
  async deleteVoucher(
    @Param('journal_id', ParseIntPipe) journalId: number,
  ) {
    return this.voucherService.deleteVoucher(journalId);
  }

  @Post(':journal_id/reverse-vouchers')
  async reverseVoucher(
    @Param('journal_id', ParseIntPipe) journalId: number,
  ) {
    return this.voucherService.reverseVoucher(journalId);
  }
  
  @Get(':journal_id/print')
  async printVoucher(@Param('journal_id', ParseIntPipe) journalId: number) {
    return this.voucherPrintService.generate(journalId);
  }
}