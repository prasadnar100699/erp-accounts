// src/modules/accounting/sync/controllers/sync.controller.ts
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

// --- DATA TRANSFER OBJECTS (DTOs) ---

export class SyncReferenceDto {
  @IsEnum(SyncReferenceType, {
    message: 'Validation Failure: referenceType must match either PURCHASE or SALES completely.',
  })
  @IsNotEmpty({ message: 'Validation Failure: referenceType is a required structural parameter.' })
  referenceType: SyncReferenceType;

  @IsInt({ message: 'Validation Failure: referenceId must be a valid tracking index integer.' })
  @IsNotEmpty({ message: 'Validation Failure: referenceId is a required structural parameter.' })
  referenceId: number;
}

// --- CONTROLLER IMPLEMENTATION ---

@ApiTags('Accounting Synchronization Engine')
@Controller('accounting/sync')
@UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
export class SyncController {
  constructor(private readonly fullSyncService: FullSyncService) {}

  // ==========================================
  // PURCHASE SYNC ROUTING DOMAIN
  // ==========================================

  @Post('purchase/:invoiceId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Synchronize a single discrete Purchase Invoice into the General Ledger' })
  @ApiParam({ name: 'invoiceId', type: 'number', description: 'Primary database key ID of the purchase target' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Purchase transaction record state synchronized successfully.',
    schema: {
      example: {
        status: 'SUCCESS',
        journalEntryId: 482,
        voucherNumber: 'PV-000145-2026',
        message: 'Posted successfully',
      },
    },
  })
  public async syncPurchaseInvoice(@Param('invoiceId', ParseIntPipe) invoiceId: number): Promise<any> {
    return this.fullSyncService.syncReference(SyncReferenceType.PURCHASE, invoiceId);
  }

  @Post('purchase/pending')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Trigger synchronization processing block loop for all approved unposted Purchase Invoices' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Batch loop execution finished processing.',
    schema: {
      example: {
        total: 45,
        success: 43,
        failed: 2,
        results: [],
      },
    },
  })
  public async syncPendingPurchases(): Promise<any> {
    return this.fullSyncService.syncPurchase();
  }

  @Get('purchase/pending/count')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Retrieve high-speed scalar trace count of remaining unposted purchase elements' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Count calculation complete.',
    schema: { example: { count: 12 } },
  })
  public async getPendingPurchaseCount(): Promise<{ count: number }> {
    const status = await this.fullSyncService.getStatus();
    return { count: status.pendingPurchaseCount };
  }

  // ==========================================
  // SALES SYNC ROUTING DOMAIN
  // ==========================================

  @Post('sales/:invoiceId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Synchronize a single discrete Sales Invoice into the General Ledger' })
  @ApiParam({ name: 'invoiceId', type: 'number', description: 'Primary database key ID of the sales target' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Sales transaction record state synchronized successfully.',
    schema: {
      example: {
        status: 'SUCCESS',
        journalEntryId: 512,
        voucherNumber: 'SV-000821-2026',
        message: 'Posted successfully',
      },
    },
  })
  public async syncSalesInvoice(@Param('invoiceId', ParseIntPipe) invoiceId: number): Promise<any> {
    return this.fullSyncService.syncReference(SyncReferenceType.SALES, invoiceId);
  }

  @Post('sales/pending')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Trigger synchronization processing block loop for all approved unposted Sales Invoices' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Batch loop execution finished processing.',
    schema: {
      example: {
        total: 120,
        success: 118,
        failed: 2,
        results: [],
      },
    },
  })
  public async syncPendingSales(): Promise<any> {
    return this.fullSyncService.syncSales();
  }

  @Get('sales/pending/count')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Retrieve high-speed scalar trace count of remaining unposted sales elements' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Count calculation complete.',
    schema: { example: { count: 87 } },
  })
  public async getPendingSalesCount(): Promise<{ count: number }> {
    const status = await this.fullSyncService.getStatus();
    return { count: status.pendingSalesCount };
  }

  // ==========================================
  // GLOBAL ENGINE ORCHESTRATION DOMAIN
  // ==========================================

  @Post('full')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Execute multi-tier sequential sync across all processing modules concurrently' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Global domain state convergence operation finished.',
    schema: {
      example: {
        purchase: { total: 10, success: 10, failed: 0, results: [] },
        sales: { total: 25, success: 24, failed: 1, results: [] },
        total: 35,
        success: 34,
        failed: 1,
        startedAt: '2026-06-25T12:00:00.000Z',
        finishedAt: '2026-06-25T12:00:03.500Z',
        duration: '3500ms',
      },
    },
  })
  public async syncEverything(): Promise<any> {
    return this.fullSyncService.syncEverything();
  }

  @Post('reference')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Synchronize a specific operational document using unified parameter matrices' })
  @ApiBody({ type: SyncReferenceDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Target identifier trace resolved and processed successfully.',
  })
  public async syncByReference(@Body() syncReferenceDto: SyncReferenceDto): Promise<any> {
    return this.fullSyncService.syncReference(
      syncReferenceDto.referenceType,
      syncReferenceDto.referenceId,
    );
  }

  @Get('status')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Fetch live structural synchronization queue sizes and status metrics' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Telemetry operational map snapshot compiled successfully.',
    schema: {
      example: {
        pendingPurchaseCount: 12,
        pendingSalesCount: 87,
        lastExecutionTime: '2026-06-25T12:00:03.500Z',
        systemStatus: 'HEALTHY',
      },
    },
  })
  public async getEngineStatus(): Promise<any> {
    return this.fullSyncService.getStatus();
  }
}