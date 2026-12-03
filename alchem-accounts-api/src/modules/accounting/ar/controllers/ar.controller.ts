// src/modules/accounting/ar/controllers/ar.controller.ts
import {
  Controller,
  Get,
  Post,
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


type UserRequest = import('express').Request & { user?: any };


@ApiTags('Accounts Receivable')
@Controller('ar')
export class ARController {
  constructor(
    private readonly arService: ARService,
    private readonly salesPrintService: ARSalesPrintService,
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
  @UseGuards(RequireAuthHeaderGuard)
  async approveReceipt(
    @Param('receipt_id', ParseIntPipe) receiptId: number,
    @Headers('authorization') authorization?: string,
  ) {
    return this.arService.approveReceipt(receiptId, 'system', authorization);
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