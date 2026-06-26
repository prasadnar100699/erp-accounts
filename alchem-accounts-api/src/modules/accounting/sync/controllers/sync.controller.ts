import {
  Controller,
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
} from '@nestjs/swagger';
import { IsEnum, IsInt, IsNotEmpty } from 'class-validator';
import { FullSyncService, SyncReferenceType } from '../services/full-sync.service';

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
  ) {}

  // ============================================================
  // PURCHASE
  // ============================================================

  /**
   * List Pending Purchase Invoices
   */
  @Get('purchase/pending')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Get Pending Purchase Invoices',
  })
  public async getPendingPurchaseInvoices() {
    return this.fullSyncService.getPendingPurchaseInvoices();
  }

  /**
   * Post ALL Pending Purchase Invoices
   */
  @Post('purchase/post/pending')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Synchronize all pending Purchase Invoices',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Completed batch purchase synchronization.',
  })
  public async syncPendingPurchases(): Promise<any> {
    return this.fullSyncService.syncPurchase();
  }

  /**
   * Post Single Purchase Invoice
   */
  @Post('purchase/:invoiceId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Synchronize Single Purchase Invoice',
  })
  @ApiParam({
    name: 'invoiceId',
    type: Number,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Purchase invoice posted successfully.',
  })
  public async syncPurchaseInvoice(
    @Param('invoiceId', ParseIntPipe)
    invoiceId: number,
  ): Promise<any> {
    return this.fullSyncService.syncReference(
      SyncReferenceType.PURCHASE,
      invoiceId,
    );
  }

  /**
   * Pending Purchase Count
   */
  @Get('purchase/pending/count')
  @HttpCode(HttpStatus.OK)
  public async getPendingPurchaseCount(): Promise<{ count: number }> {
    const status = await this.fullSyncService.getStatus();

    return {
      count: status.pendingPurchaseCount,
    };
  }

  // ============================================================
  // SALES
  // ============================================================

  @Post('sales/post/pending')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Synchronize all pending Sales Invoices',
  })
  public async syncPendingSales(): Promise<any> {
    return this.fullSyncService.syncSales();
  }

  @Post('sales/:invoiceId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Synchronize Single Sales Invoice',
  })
  @ApiParam({
    name: 'invoiceId',
    type: Number,
  })
  public async syncSalesInvoice(
    @Param('invoiceId', ParseIntPipe)
    invoiceId: number,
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

    return {
      count: status.pendingSalesCount,
    };
  }

  @Get('sales/pending')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Get Pending Sales Invoices',
  })
  public async getPendingSalesInvoices(
    @Query() query: any   // or create a proper DTO
  ) {
    return this.fullSyncService.getPendingSalesInvoices(query);
  }

  @Get('sales/:invoiceId/details')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Get Single Sales Invoice Details + Accounting Preview',
  })
  @ApiParam({
    name: 'invoiceId',
    type: Number,
  })
  public async getSalesInvoiceDetails(
    @Param('invoiceId', ParseIntPipe) invoiceId: number,
  ) {
    return this.fullSyncService.getSalesInvoiceDetails(invoiceId);
  }

  // ============================================================
  // FULL SYNC
  // ============================================================

  @Post('full')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Synchronize Everything',
  })
  public async syncEverything(): Promise<any> {
    return this.fullSyncService.syncEverything();
  }

  // ============================================================
  // GENERIC REFERENCE
  // ============================================================

  @Post('reference')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Synchronize by Reference',
  })
  @ApiBody({
    type: SyncReferenceDto,
  })
  public async syncByReference(
    @Body()
    dto: SyncReferenceDto,
  ): Promise<any> {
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
  @ApiOperation({
    summary: 'Synchronization Status',
  })
  public async getEngineStatus(): Promise<any> {
    return this.fullSyncService.getStatus();
  }
}