// src/modules/accounting/voucher/controllers/voucher.controller.ts
import { Controller, Get, Delete, Query, Patch, Param, Body, ParseIntPipe, Post, UsePipes, ValidationPipe, UseGuards, ForbiddenException } from '@nestjs/common';
import { VoucherService } from '../services/voucher.service';
import { VoucherQueryDto } from '../dto/voucher-query.dto';
import { UpdateVoucherDto } from '../dto/update-voucher.dto';
import { CreateReceiptVoucherDto } from '../dto/create-receipt-voucher.dto';
import { CreatePaymentVoucherDto } from '../dto/create-payment-voucher.dto';
import { CreateContraVoucherDto } from '../dto/create-contra-voucher.dto';
import { CreateJournalVoucherDto } from '../dto/create-journal-voucher.dto';
import { PostVoucherDto } from '../dto/post-voucher.dto';
import { VoucherPrintService } from '../services/voucher-print.service';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../../auth/interfaces/current-user.interface';
import { JwtAuthGuard } from '../../../../common/guards/jwt.guard';


@Controller('journals')
export class VoucherController {
  constructor(
    private readonly voucherService: VoucherService,
    private readonly voucherPrintService: VoucherPrintService,
  ) {}

  private userKey(user?: AuthenticatedUser): number {
    const key = Number(user?.user_key ?? user?.id);
    if (!Number.isInteger(key) || key <= 0) throw new ForbiddenException('Unable to identify the logged-in user.');
    return key;
  }

  @UseGuards(JwtAuthGuard)
  @Post(':journal_id/edit-requests')
  submitEditRequest(
    @Param('journal_id', ParseIntPipe) journalId: number,
    @Body() body: { changes: any; reason: string },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.voucherService.submitVoucherEdit(journalId, body, this.userKey(user), String(user?.username || user?.email || this.userKey(user)));
  }

  @UseGuards(JwtAuthGuard)
  @Get(':journal_id/edit-history')
  getEditHistory(@Param('journal_id', ParseIntPipe) journalId: number, @CurrentUser() user: AuthenticatedUser) {
    return this.voucherService.getVoucherEditHistory(journalId, this.userKey(user));
  }

  @UseGuards(JwtAuthGuard)
  @Post('edit-requests/:requestId/review')
  reviewEditRequest(
    @Param('requestId', ParseIntPipe) requestId: number,
    @Body() body: { decision: 'APPROVE' | 'REJECT'; remarks?: string },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (!['APPROVE', 'REJECT'].includes(body?.decision)) throw new ForbiddenException('Decision must be APPROVE or REJECT.');
    return this.voucherService.reviewVoucherEdit(requestId, body.decision, body.remarks || '', this.userKey(user), String(user?.username || user?.email || this.userKey(user)));
  }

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
    return this.voucherService.createManualJournal(payload, undefined, true);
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