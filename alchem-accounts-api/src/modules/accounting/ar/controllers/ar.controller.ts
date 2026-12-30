// src/modules/accounting/ar/controllers/ar.controller.ts
import {
  Controller,
  BadRequestException,
  Get,
  Post,
  Patch,
  Query,
  Body,
  UsePipes,
  ValidationPipe,
  Param,
  ParseIntPipe,
  HttpCode,
  HttpStatus,
  Headers,
  UseGuards,
  Req,
} from '@nestjs/common';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../../auth/interfaces/current-user.interface';
import { JwtAuthGuard } from '../../../../common/guards/jwt.guard';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { RequireAuthHeaderGuard } from '../../../../infrastructure/http/require-auth-header.guard';
import { ARService } from '../services/ar.service';
import { ARCustomerQueryDto } from '../dto/ar-customer-query.dto';
import { PaginatedARCustomersResponse } from '../dto/ar-customer-response.dto';
import { ARCustomerDetailResponseDto } from '../dto/ar-customer-detail-response.dto';
import { CreateReceiptDto } from '../dto/create-receipt.dto';
import { ConfirmReceiptDto } from '../dto/confirm-receipt.dto';
import { ReceiptAllocateDto } from '../dto/receipt-allocation.dto';
import { ReceiptResponseDto } from '../dto/receipt-response.dto';
import { ManualAdjustmentDto } from '../dto/manual-adjustment.dto';
import { ARAgingQueryDto } from '../dto/ar-aging-query.dto';
import { ARSalesPrintService } from '../services/ar-sales-print.service';
import { ARCreditInvoiceQueryDto } from '../dto/ar-credit-invoice-query.dto';
import { ApprovalService } from '../../../approval/approval.service';


type UserRequest = import('express').Request & { user?: any };


@ApiTags('Accounts Receivable')
@Controller('ar')
export class ARController {
  constructor(
    private readonly arService: ARService,
    private readonly salesPrintService: ARSalesPrintService,
    private readonly approvalService: ApprovalService,
  ) {}

  @Get('customers')
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  async listCustomers(@Query() queryDto: ARCustomerQueryDto) {
    delete queryDto.fiscal_period_id;
    return this.arService.listCustomers(queryDto);
  }


  @Get('banks/mapped')
  getMappedBanks() {
    return this.arService.getMappedBanks();
  }

  @Get('customers/:client_id')
  @ApiOperation({ summary: 'Get intensive financial performance and tracking history for an individual customer' })
  @ApiResponse({ status: 200, type: ARCustomerDetailResponseDto })
  @ApiResponse({ status: 404, description: 'Customer not found' })
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  async getCustomerDetail(
    @Param('client_id', ParseIntPipe) clientId: number,
    @Query('fiscal_period_id') fiscalPeriodId?: number,   // Keep for future
  ): Promise<ARCustomerDetailResponseDto> {
    // Temporarily ignore fiscal_period for detail view until frontend is updated
    return this.arService.getCustomerDetail(clientId, undefined);
  }

  // ────────────────────────────────────────────────
  // RECEIPTS
  // ────────────────────────────────────────────────

  @Post('receipts')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new AR receipt' })
  @UseGuards(RequireAuthHeaderGuard)
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  async createReceipt(
    @Body() dto: CreateReceiptDto,
    @Query('fiscal_period_id') fiscalPeriodId?: number,
    @Headers('authorization') authorization?: string,
  ) {
    dto.auth_token = authorization;
    return this.arService.createReceipt(dto);
  }

  @Get('receipts/:receipt_id')
  @ApiOperation({ summary: 'Get a receipt by ID' })
  async getReceipt(
    @Param('receipt_id', ParseIntPipe) receiptId: number,
  ): Promise<ReceiptResponseDto> {
    return this.arService.getReceipt(receiptId);
  }

  @Get('receipts')
  @ApiOperation({ summary: 'List receipts' })
  async listReceipts(@Query() filters: any) {
    return this.arService.listReceipts(filters);
  }

  @Patch('receipts/:receipt_id/payment-details')
  @UseGuards(JwtAuthGuard)
  async updateReceiptPaymentDetails(
    @Param('receipt_id', ParseIntPipe) receiptId: number,
    @Body() body: any,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const userKey = Number(user?.user_key ?? user?.id);
    if (!Number.isInteger(userKey) || userKey <= 0) throw new BadRequestException('Unable to identify the editing user');
    const actorName = user?.username || user?.email || 'Accounts';
    return this.arService.updateReceiptPaymentDetails(receiptId, body, { id: userKey, name: actorName });
  }

  @Post('receipts/:receipt_id/confirm')
  @UseGuards(RequireAuthHeaderGuard)
  async confirmReceipt(
    @Param('receipt_id', ParseIntPipe) receiptId: number,
    @Body() dto: ConfirmReceiptDto,
    @Headers('authorization') authorization?: string,
    @Req() req?: UserRequest,
  ) {
    const actorName =
      req?.user?.name ||
      req?.user?.fullName ||
      req?.user?.username ||
      req?.user?.email ||
      'system';
    return this.arService.confirmReceipt(receiptId, dto, actorName, authorization);
  }

  @Get('receipts/:receipt_id/review-preview')
  @UseGuards(JwtAuthGuard)
  async getReceiptReviewPreview(
    @Param('receipt_id', ParseIntPipe) receiptId: number,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const userKey = Number(user?.user_key ?? user?.id);
    if (!Number.isInteger(userKey) || userKey <= 0) throw new BadRequestException('Unable to identify reviewing user. JWT must contain a valid user_key or user ID claim.');
    const claim = await this.approvalService.claimPendingEntityForReview('CLIENT_RECEIPT', 'ClientReceipt', receiptId, userKey);
    try {
      return await this.arService.getReceiptReviewPreview(receiptId);
    } finally {
      if (claim?.id) await this.approvalService.releaseReviewClaim(Number(claim.id));
    }
  }

  @Patch('receipts/:receipt_id/review-lines')
  @UseGuards(JwtAuthGuard)
  async updateReceiptReviewLines(
    @Param('receipt_id', ParseIntPipe) receiptId: number,
    @Body() body: { lines: any[] },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const userKey = Number(user?.user_key ?? user?.id);
    if (!Number.isInteger(userKey) || userKey <= 0) throw new BadRequestException('Unable to identify reviewing user. JWT must contain a valid user_key or user ID claim.');
    const claim = await this.approvalService.claimPendingEntityForReview('CLIENT_RECEIPT', 'ClientReceipt', receiptId, userKey);
    try {
      const actor = user?.username || user?.email || 'Accounts';
      return await this.arService.updateReceiptReviewLines(receiptId, body?.lines, actor);
    } finally {
      if (claim?.id) await this.approvalService.releaseReviewClaim(Number(claim.id));
    }
  }

  @Post('receipts/:receipt_id/review')
  @UseGuards(JwtAuthGuard)
  async reviewCashierReceipt(
    @Param('receipt_id', ParseIntPipe) receiptId: number,
    @Body() body: { decision: 'APPROVE' | 'REJECT'; remarks?: string },
    @Headers('authorization') authorization: string | undefined,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const userKey = Number(user?.user_key ?? user?.id);
    if (!Number.isInteger(userKey) || userKey <= 0) throw new BadRequestException('Unable to identify approving user. JWT must contain a valid user_key or user ID claim.');
    if (!['APPROVE', 'REJECT'].includes(body?.decision)) throw new BadRequestException('Decision must be APPROVE or REJECT.');
    const request = await this.approvalService.claimPendingEntityForReview('CLIENT_RECEIPT', 'ClientReceipt', receiptId, userKey);
    try {
      const actorName = user?.username || user?.email || 'Accounts';
      if (body.decision === 'APPROVE') {
        await this.arService.approveReceipt(receiptId, actorName, authorization);
      } else {
        await this.arService.rejectReceipt(receiptId, actorName, body.remarks || '');
      }
      // A null request means approval is disabled or no approvers are
      // configured. The receipt was processed directly, so there is no
      // approval_requests row to finalize or release.
      if (request?.id) {
        await this.approvalService.finishReview(Number(request.id), userKey, body.decision === 'APPROVE' ? 'APPROVED' : 'REJECTED', body.remarks);
      }
      return { success: true, status: body.decision === 'APPROVE' ? 'APPROVED' : 'REJECTED', message: body.decision === 'APPROVE' ? 'Receipt approved and posted to GL.' : 'Receipt rejected.' };
    } catch (error) {
      if (request?.id) await this.approvalService.releaseReviewClaim(Number(request.id));
      throw error;
    }
  }

  @Post('receipts/:receipt_id/allocate')
  @ApiOperation({ summary: 'Allocate a confirmed receipt to invoices' })
  async allocateReceipt(
    @Param('receipt_id', ParseIntPipe) receiptId: number,
    @Body() dto: ReceiptAllocateDto,
  ) {
    // TODO: replace 'system' with the authenticated user once a guard is wired in
    return this.arService.allocateReceipt(receiptId, dto, 'system');
  }

  @Post('receipts/:receipt_id/approve')
  @UseGuards(JwtAuthGuard)
  async approveReceipt(
    @Param('receipt_id', ParseIntPipe) receiptId: number,
    @Headers('authorization') authorization: string | undefined,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    // Legacy endpoint is retained for compatibility but now enforces the
    // same assigned-approver workflow; it can no longer bypass approval.
    return this.reviewCashierReceipt(receiptId, { decision: 'APPROVE' }, authorization, user);
  }

  @Post('manual-adjust')
  @UseGuards(RequireAuthHeaderGuard)
  async manualAdjust(
    @Body() dto: ManualAdjustmentDto,
    @Headers('authorization') authorization?: string,
  ) {
    dto.auth_token = authorization;
    const performedBy = dto.created_by?.trim() || 'system';
    return this.arService.manualAdjustOnAccountToInvoice(dto, performedBy);
  }

  @Get('aging/customers')
  async getAging(@Query() query: ARAgingQueryDto) {
    return this.arService.getAgingSummary(query);
  }

  @Get('aging/customers/:client_id/invoices')
  async getAgingInvoices(
    @Param('client_id', ParseIntPipe) clientId: number,
    @Query('as_of_date') asOfDate?: string,
  ) {
    return this.arService.getAgingInvoices(clientId, asOfDate);
  }

  @Get('cash-ledgers')
  getCashLedgers() {
    return this.arService.getCashLedgers();
  }

  @Get('sales-invoices/:sales_inv_id/print')
  @ApiOperation({ summary: 'Data for sales invoice / DN / PI / CN PDF' })
  getSalesInvoicePrint(@Param('sales_inv_id', ParseIntPipe) id: number) {
    return this.salesPrintService.getSalesInvoicePrint(id);
  }

  @Get('credit-invoices')
  @ApiOperation({ summary: 'Approved credit sales invoices that are posted to accounting (voucher created)' })
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  async listCreditInvoices(@Query() query: ARCreditInvoiceQueryDto) {
    return this.arService.listCreditInvoices(query);
  }
}