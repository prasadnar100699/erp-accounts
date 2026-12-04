// src/modules/accounting/cashier-unified/controllers/cashier.controller.ts
import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Req,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import type { Request } from 'express';
import { JwtAuthGuard } from '../../../../common/guards/jwt.guard';
import { CashEmployeeExpenseService } from '../services/cash-employee-expense.service';
import {
  CashHistoryDetailService,
  type CashHistoryDetailResponse,
} from '../services/cash-history-detail.service';
import { CashierService } from '../services/cashier.service';
import { CashVoucherService } from '../services/cash-voucher.service';
import { CashierQueryDto } from '../dto/cashier-query.dto';
import { ConfirmPaymentDto } from '../dto/confirm-payment.dto';
import { CashVoucherQueryDto } from '../dto/cash-voucher.dto';
import { CashVoucherPrintService } from '../services/cash-voucher-print.service';
import { CashSalesReceiveService } from '../services/cash-sales-receive.service';
import { ReceiveCashInvoiceDto } from '../dto/receive-cash-invoice.dto';
import { CashReceiveVoucherPrintService } from '../services/cash-receive-voucher-print.service';
import { MergeConfirmPaymentDto } from '../dto/merge-confirm-payment.dto';
import { CustomerReceiptDto } from '../dto/customer-receipt.dto';
import { CashierCustomerReceiptService } from '../services/cashier-customer-receipt.service';
import { PaymentModeRulesService } from '../services/payment-mode-rules.service';
import { CreditClientPaymentService } from '../services/credit-client-payment.service';
import { CreditClientPaymentQueryDto } from '../dto/credit-client-payment-query.dto';
import {
  MarkStiCashInvoicePaidDto,
  StiCashEligibleInvoicesQueryDto,
} from '../dto/sti-cash-query.dto';


type UserRequest = Request & { user?: any };

@Controller('cashier')
@UseGuards(JwtAuthGuard)
export class CashierController {
  constructor(
    private readonly cashierService: CashierService,
    private readonly cashVoucherService: CashVoucherService,
    private readonly cashVoucherPrintService: CashVoucherPrintService,
    private readonly cashReceiveVoucherPrintService: CashReceiveVoucherPrintService,
    private readonly cashSalesReceiveService: CashSalesReceiveService,
    private readonly cashEmployeeExpenseService: CashEmployeeExpenseService,
    private readonly cashHistoryDetailService: CashHistoryDetailService,
    private readonly customerReceiptService: CashierCustomerReceiptService,
    private readonly creditClientPayments: CreditClientPaymentService,
    private readonly paymentModeRules: PaymentModeRulesService,
  ) {}

  // ── Unified Cash Desk ──────────────────────────────────────────

  @Get('cash-payments')
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  async getCashPayments(@Query() query: CashVoucherQueryDto) {
    return this.cashVoucherService.getCashPayments(query);
  }

  @Get('cash-sales-receives')
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  async getCashSalesReceives(@Query() query: CashVoucherQueryDto) {
    return this.cashVoucherService.getCashSalesReceives(query);
  }

  @Get('attachments/:documentKey/download')
  async downloadAttachment(
    @Param('documentKey', ParseIntPipe) documentKey: number,
  ) {
    return this.cashVoucherService.downloadAttachment(documentKey);
  }

  // ── SI expenses ────────────────────────────────────────────────

  @Get('si-expenses')
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  async getSiExpenses(@Query() query: CashierQueryDto) {
    return this.cashierService.getSiExpenses(query);
  }

  @Post('si-expenses/:expenseId/confirm')
  @HttpCode(HttpStatus.CREATED)
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  async confirmPayment(
    @Param('expenseId', ParseIntPipe) expenseId: number,
    @Body() dto: ConfirmPaymentDto,
    @Req() req: UserRequest,
  ) {
    return this.cashierService.confirmPayment(expenseId, dto, req.user);
  }

  @Get('summary')
  async getSummary() {
    return this.cashierService.getSummary();
  }

  @Get('si-expenses/paid')
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  async getPaidSiExpenses(@Query() query: CashierQueryDto) {
    return this.cashierService.getPaidSiExpenses(query);
  }

  @Get('si-expenses/paid/:expenseId')
  async getPaidExpenseDetail(
    @Param('expenseId', ParseIntPipe) expenseId: number,
  ) {
    return this.cashierService.getExpenseDetail(expenseId);
  }

  @Get('si-expenses/paid/:expenseId/vouchers/:auditId/print')
  async getVoucherPrint(
    @Param('expenseId', ParseIntPipe) expenseId: number,
    @Param('auditId', ParseIntPipe) auditId: number,
  ) {
    return this.cashierService.getVoucherPrintData(expenseId, auditId);
  }

  // ── Cash History ───────────────────────────────────────────────

  @Get('payment-history')
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  async getPaymentHistory(
    @Query('search') search?: string,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
    @Query('sourceType') sourceType?: string,
    @Query('cashier') cashier?: string,
    @Query('direction') direction?: 'IN' | 'OUT',
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.cashierService.getCashPaymentHistory({
      search,
      fromDate,
      toDate,
      sourceType,
      paidBy: cashier ? Number(cashier) : undefined,
      direction,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 50,
    });
  }

  @Get('transactions/:cashTransactionId/detail')
  async getCashTransactionDetail(
    @Param('cashTransactionId', ParseIntPipe) cashTransactionId: number,
  ): Promise<CashHistoryDetailResponse> {
    return this.cashHistoryDetailService.getDetail(cashTransactionId);
  }

  @Get('cash-payments/:cashTransactionId/voucher/pdf')
  async getCashPaymentVoucherPdf(
    @Param('cashTransactionId', ParseIntPipe) cashTransactionId: number,
    @Query('receiver') receiver?: string,
  ) {
    return this.cashVoucherPrintService.generate(cashTransactionId, receiver);
  }

  // Add endpoint right next to @Get('cash-payments/:cashTransactionId/voucher/pdf'):
  @Get('cash-sales-receives/:cashTransactionId/voucher/pdf')
  async getCashReceiveVoucherPdf(
    @Param('cashTransactionId', ParseIntPipe) cashTransactionId: number,
    @Query('payer') payer?: string,
  ) {
    return this.cashReceiveVoucherPrintService.generate(cashTransactionId, payer);
  }

  @Get('cash-sales-receives/filters')
  async getCashSalesReceiveFilters(
    @Query('companyKey', new ParseIntPipe({ optional: true })) companyKey?: number,
  ) {
    return this.cashVoucherService.getCashSalesReceiveFilters(companyKey);
  }

  @Post('cash-sales-receives/:invoiceId/receive')
  @HttpCode(HttpStatus.CREATED)
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  async receiveCashSalesInvoice(
    @Param('invoiceId', ParseIntPipe) invoiceId: number,
    @Body() dto: ReceiveCashInvoiceDto,
    @Req() req: UserRequest,
    @Headers('authorization') authorization?: string,
  ) {
    return this.cashSalesReceiveService.receive(invoiceId, dto, req.user, authorization);
  }

  @Get('payment-modes')
  async getReceiptPaymentModes(
    @Query('clientKind') clientKind?: 'CASH' | 'CREDIT',
  ) {
    return {
      success: true,
      data: await this.paymentModeRules.listForCashier(clientKind),
    };
  }

  @Post(['customer-receipts', 'credit-client-payments'])
  @HttpCode(HttpStatus.CREATED)
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  async receiveCustomerReceipt(
    @Body() dto: CustomerReceiptDto,
    @Req() req: UserRequest,
    @Headers('authorization') authorization?: string,
  ) {
    const receipt: any = await this.customerReceiptService.receive(dto, req.user, authorization);
    return {
      success: true,
      message: receipt.message,
      data: receipt,
    };
  }

  @Post('employee-expenses/:kind/:recordId/confirm')
  @HttpCode(HttpStatus.CREATED)
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  async confirmEmployeeExpenseCash(
    @Param('kind') kind: string,
    @Param('recordId', ParseIntPipe) recordId: number,
    @Body() dto: ConfirmPaymentDto,
    @Req() req: UserRequest,
  ) {
    return this.cashEmployeeExpenseService.confirm(kind, recordId, dto, req.user);
  }

  @Get('cash-expenses')
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  async getCashExpenses(@Query() query: CashVoucherQueryDto) {
    return this.cashVoucherService.getCashEmployeeExpenses(query);
  }

  @Get('sti-cash/eligible-invoices')
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  async getStiCashEligibleInvoices(
    @Query() query: StiCashEligibleInvoicesQueryDto,
  ) {
    return this.cashierService.getStiCashEligibleInvoices(query);
  }

  @Post('sti-cash/:expenseId/mark-paid')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  async markStiCashInvoicePaid(
    @Param('expenseId', ParseIntPipe) expenseId: number,
    @Body() dto: MarkStiCashInvoicePaidDto,
    @Req() req: UserRequest,
  ) {
    return this.cashierService.markStiCashInvoicePaid(
      expenseId,
      dto.paymentDate,
      req.user,
    );
  }

  @Get('sti-cash/history')
  async getStiCashHistory(
    @Query('search') search?: string,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
    @Query('clientId') clientId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.cashierService.getStiCashHistory({
      search,
      fromDate,
      toDate,
      clientId: clientId ? Number(clientId) : undefined,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
    });
  }

  @Get('sti-cash/history/:groupId/items')
  async getStiCashHistoryItems(
    @Param('groupId', ParseIntPipe) groupId: number,
  ) {
    return {
      success: true,
      data: await this.cashierService.getStiCashHistoryItems(groupId),
    };
  }

  @Post('si-expenses/merge-confirm')
  @HttpCode(HttpStatus.CREATED)
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  async confirmMergedPayment(
    @Body() dto: MergeConfirmPaymentDto,
    @Req() req: UserRequest,
  ) {
    return this.cashierService.confirmMergedPayment(dto, req.user);
  }

  @Get('voucher-details/:sourceType/:sourceId')
  async getCashVoucherDetails(
    @Param('sourceType') sourceType: string,
    @Param('sourceId', ParseIntPipe) sourceId: number,
    @Query('cashTransactionId', new ParseIntPipe({ optional: true })) cashTransactionId?: number,
  ) {
    return this.cashVoucherService.getCashVoucherDetails(sourceType, sourceId, cashTransactionId);
  }

  @Get('cash-importation-expenses')
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  async getCashImportationExpenses(@Query() query: CashVoucherQueryDto) {
    return this.cashVoucherService.getCashImportationExpenses(query);
  }

  @Get('cash-importation-expenses/:sourceType/:sourceId')
  async getCashImportationExpenseDetail(
    @Param('sourceType') sourceType: 'PURCHASE_EXPENSE' | 'DMC',
    @Param('sourceId', ParseIntPipe) sourceId: number,
    @Query('cashTransactionId', new ParseIntPipe({ optional: true }))
    cashTransactionId?: number,
  ) {
    return this.cashVoucherService.getImportationCashDetail(
      sourceType,
      sourceId,
      cashTransactionId,
    );
  }

  // ── Credit Client Payments ───────────────────────────────
  @Get('credit-client-payments')
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  async listCreditClientPayments(
    @Query() query: CreditClientPaymentQueryDto,
  ) {
    return this.creditClientPayments.list(query);
  }

  @Get('credit-client-payments/:id')
  async getCreditClientPayment(
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.creditClientPayments.detail(id);
  }
}