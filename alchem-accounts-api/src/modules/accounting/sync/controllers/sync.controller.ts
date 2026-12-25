import {
  Controller,
  BadRequestException,
  Post,
  Get,
  Param,
  Body,
  HttpCode,
  HttpStatus,
  ParseIntPipe,
  UsePipes,
  ValidationPipe,
  Query,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiBody,
  ApiQuery,
} from '@nestjs/swagger';
import { IsEnum, IsInt, IsNotEmpty } from 'class-validator';
import { FullSyncService, SyncReferenceType } from '../services/full-sync.service';
import { AgentInvoiceSyncService } from '../services/agent-invoice-sync.service';
import { PostingHistoryService } from '../services/posting-history.service';
import { InventoryAccountingSyncService } from '../services/inventory-accounting-sync.service';
import type { InventorySourceType } from '../services/inventory-accounting-sync.service';

export class SyncReferenceDto {
  @IsEnum(SyncReferenceType)
  @IsNotEmpty()
  referenceType: SyncReferenceType;

  @IsInt()
  @IsNotEmpty()
  referenceId: number;
}

@ApiTags('Accounting Synchronization Engine')
@Controller('accounting/sync')
@UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
export class SyncController {
  constructor(
    private readonly fullSyncService: FullSyncService,
    private readonly postingHistoryService: PostingHistoryService,
    private readonly agentInvoiceSyncService: AgentInvoiceSyncService,
    private readonly inventoryAccountingSyncService: InventoryAccountingSyncService,
  ) {}

  // ============================================================
  // PURCHASE
  // ============================================================

  @Get('purchase/pending')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get Pending Purchase Invoices' })
  public async getPendingPurchaseInvoices(@Query('ledger_status') ledgerStatus: string = 'ALL') {
    return this.fullSyncService.getPendingPurchaseInvoices(ledgerStatus);
  }

  @Post('purchase/post/pending')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Synchronize all pending Purchase Invoices' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Completed batch purchase synchronization.',
  })
  public async syncPendingPurchases(): Promise<any> {
    return this.fullSyncService.syncPurchase();
  }

  @Post('purchase/:invoiceId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Synchronize Single Purchase Invoice' })
  @ApiParam({ name: 'invoiceId', type: Number })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Purchase invoice posted successfully.',
  })
  public async syncPurchaseInvoice(
    @Param('invoiceId', ParseIntPipe) invoiceId: number,
  ): Promise<any> {
    return this.fullSyncService.syncReference(
      SyncReferenceType.PURCHASE,
      invoiceId,
    );
  }

  @Get('purchase/pending/count')
  @HttpCode(HttpStatus.OK)
  public async getPendingPurchaseCount(): Promise<{ count: number }> {
    const status = await this.fullSyncService.getStatus();
    return { count: status.pending_purchase_count };
  }

  @Get('purchase/:invoiceId/details')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Get Single Purchase Invoice Details + Accounting Preview',
  })
  @ApiParam({ name: 'invoiceId', type: Number })
  public async getPurchaseInvoiceDetails(
    @Param('invoiceId', ParseIntPipe) invoiceId: number,
  ) {
    return this.fullSyncService.getPurchaseInvoiceDetails(invoiceId);
  }

  // ============================================================
  // SALES
  // ============================================================

  @Post('sales/post/pending')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Synchronize all pending Sales Invoices' })
  public async syncPendingSales(): Promise<any> {
    return this.fullSyncService.syncSales();
  }

  @Post('sales/:invoiceId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Synchronize Single Sales Invoice' })
  @ApiParam({ name: 'invoiceId', type: Number })
  public async syncSalesInvoice(
    @Param('invoiceId', ParseIntPipe) invoiceId: number,
  ): Promise<any> {
    return this.fullSyncService.syncReference(
      SyncReferenceType.SALES,
      invoiceId,
    );
  }

  @Get('sales/pending/count')
  @HttpCode(HttpStatus.OK)
  public async getPendingSalesCount(): Promise<{ count: number }> {
    const status = await this.fullSyncService.getStatus();
    return { count: status.pending_sales_count };
  }

  @Get('sales/pending')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get Pending Sales Invoices' })
  public async getPendingSalesInvoices(@Query() query: any) {
    return this.fullSyncService.getPendingSalesInvoices(query);
  }

  @Get('sales/:invoiceId/details')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Get Single Sales Invoice Details + Accounting Preview',
  })
  @ApiParam({ name: 'invoiceId', type: Number })
  public async getSalesInvoiceDetails(
    @Param('invoiceId', ParseIntPipe) invoiceId: number,
  ) {
    return this.fullSyncService.getSalesInvoiceDetails(invoiceId);
  }

  // ============================================================
  // AGENT INVOICES
  // ============================================================

  @Get('agent/pending')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get pending Agent Invoices ready to post' })
  public async getPendingAgentInvoices() {
    return this.agentInvoiceSyncService.getPendingQueue();
  }

  @Get('agent/pending/count')
  @HttpCode(HttpStatus.OK)
  public async getPendingAgentCount(): Promise<{ count: number }> {
    const count = await this.agentInvoiceSyncService.getPendingCount();
    return { count };
  }

  /**
   * Agent invoice details + FX + accounting preview (Posting Center drawer).
   * Must be registered before POST agent/:paymentWaitingId is fine;
   * path is distinct: .../agent/:id/accounting-preview
   */
  @Get('agent/:paymentWaitingId/accounting-preview')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Get Agent Invoice Details + Accounting Preview',
    description:
      'Returns invoice header, currency, invoice FX rate, local conversion, and journal preview lines for the Posting Center details drawer.',
  })
  @ApiParam({ name: 'paymentWaitingId', type: Number })
  public async getAgentAccountingPreview(
    @Param('paymentWaitingId', ParseIntPipe) paymentWaitingId: number,
  ) {
    return this.agentInvoiceSyncService.getInvoiceDetails(paymentWaitingId);
  }

  /** Alias matching purchase style: GET agent/:id/details */
  @Get('agent/:paymentWaitingId/details')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get Agent Invoice Details (alias of accounting-preview)' })
  @ApiParam({ name: 'paymentWaitingId', type: Number })
  public async getAgentInvoiceDetails(
    @Param('paymentWaitingId', ParseIntPipe) paymentWaitingId: number,
  ) {
    return this.agentInvoiceSyncService.getInvoiceDetails(paymentWaitingId);
  }

  @Post('agent/post/pending')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Post all pending Agent Invoices' })
  public async syncPendingAgentInvoices() {
    return this.agentInvoiceSyncService.syncPending();
  }

  @Post('agent/:paymentWaitingId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Post single Agent Invoice' })
  @ApiParam({ name: 'paymentWaitingId', type: Number })
  public async syncAgentInvoice(
    @Param('paymentWaitingId', ParseIntPipe) paymentWaitingId: number,
  ) {
    return this.agentInvoiceSyncService.syncInvoice(paymentWaitingId);
  }

  // ============================================================
  // FULL SYNC
  // ============================================================

  @Post('full')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Synchronize Everything' })
  public async syncEverything(): Promise<any> {
    return this.fullSyncService.syncEverything();
  }

  // ============================================================
  // GENERIC REFERENCE
  // ============================================================

  @Post('reference')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Synchronize by Reference' })
  @ApiBody({ type: SyncReferenceDto })
  public async syncByReference(@Body() dto: SyncReferenceDto): Promise<any> {
    return this.fullSyncService.syncReference(
      dto.referenceType,
      dto.referenceId,
    );
  }

  // ============================================================
  // STATUS
  // ============================================================

  @Get('status')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Synchronization Status' })
  public async getEngineStatus(): Promise<any> {
    return this.fullSyncService.getStatus();
  }

  // ============================================================
  // POSTING HISTORY
  // ============================================================

  @Get('postings')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Get Posting History',
    description:
      'Retrieve paginated list of posted journal entries with filtering support',
  })
  @ApiQuery({ name: 'skip', type: Number, required: false })
  @ApiQuery({ name: 'limit', type: Number, required: false })
  @ApiQuery({ name: 'search', type: String, required: false })
  @ApiQuery({ name: 'referenceType', type: String, required: false })
  @ApiQuery({ name: 'voucherType', type: String, required: false })
  @ApiQuery({
    name: 'status',
    type: String,
    required: false,
    enum: ['POSTED', 'DRAFT'],
  })
  @ApiQuery({ name: 'companyId', type: Number, required: false })
  @ApiQuery({ name: 'branchId', type: Number, required: false })
  @ApiQuery({ name: 'fromDate', type: String, required: false })
  @ApiQuery({ name: 'toDate', type: String, required: false })
  public async getPostingHistory(@Query() query: any) {
    return this.postingHistoryService.getPostingHistory(query);
  }

  @Get('postings/:journalId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get Journal Entry Details' })
  @ApiParam({ name: 'journalId', type: Number })
  public async getPostingDetails(
    @Param('journalId', ParseIntPipe) journalId: number,
  ) {
    return this.postingHistoryService.getPostingDetails(journalId);
  }

  @Get('postings/summary')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get Posting Summary Statistics' })
  public async getPostingSummary() {
    return this.postingHistoryService.getPostingSummary();
  }

  @Get('postings/voucher/:voucherNumber')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get Voucher by Voucher Number' })
  @ApiParam({ name: 'voucherNumber', type: String })
  public async getVoucher(@Param('voucherNumber') voucherNumber: string) {
    return this.postingHistoryService.getVoucher(voucherNumber);
  }

  @Get('postings/reference/:referenceType/:referenceId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get Posting History by Reference' })
  @ApiParam({ name: 'referenceType', type: String })
  @ApiParam({ name: 'referenceId', type: Number })
  public async getReferenceHistory(
    @Param('referenceType') referenceType: string,
    @Param('referenceId', ParseIntPipe) referenceId: number,
  ) {
    return this.postingHistoryService.getReferenceHistory(
      referenceType,
      referenceId,
    );
  }

  // ============================================================
  // INVENTORY ACCOUNTING (Opening Stock / Adjustments / Supplier Returns)
  // ============================================================
  @Get('inventory/queue')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get inventory transactions awaiting accounting posting' })
  public async getInventoryPostingQueue(@Query('sourceType') sourceType?: InventorySourceType) {
    return this.inventoryAccountingSyncService.getQueue(sourceType);
  }

  @Get('inventory/:sourceType/:sourceId/preview')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get inventory transaction accounting preview' })
  public async getInventoryPostingPreview(
    @Param('sourceType') sourceType: InventorySourceType,
    @Param('sourceId', ParseIntPipe) sourceId: number,
  ) {
    const allowed = ['OPENING_STOCK', 'STOCK_ADJUSTMENT', 'SUPPLIER_MATERIAL_RETURN'];
    if (!allowed.includes(sourceType)) throw new BadRequestException(`Unsupported inventory source type: ${sourceType}`);
    return this.inventoryAccountingSyncService.getPreview(sourceType, sourceId);
  }

  @Post('inventory/post/pending')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Post all eligible inventory transactions' })
  public async postPendingInventory(
    @Query('sourceType') sourceType?: InventorySourceType,
    @Query('limit') limit?: string,
    @Query('postingDate') postingDate?: string,
  ) {
    return this.inventoryAccountingSyncService.postPending(sourceType, Number(limit || 100), postingDate);
  }

  @Post('inventory/:sourceType/:sourceId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Post one inventory transaction to the general ledger' })
  public async postInventoryRecord(
    @Param('sourceType') sourceType: InventorySourceType,
    @Param('sourceId', ParseIntPipe) sourceId: number,
    @Query('postingDate') postingDate?: string,
  ) {
    const allowed = ['OPENING_STOCK', 'STOCK_ADJUSTMENT', 'SUPPLIER_MATERIAL_RETURN'];
    if (!allowed.includes(sourceType)) throw new BadRequestException(`Unsupported inventory source type: ${sourceType}`);
    return this.inventoryAccountingSyncService.postOneById(sourceType, sourceId, postingDate);
  }

  @Get('inventory/history')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get inventory accounting posting history stored in Accounts DB' })
  public async getInventoryPostingHistory(@Query() query: any) {
    return this.inventoryAccountingSyncService.getHistory(query);
  }

}
