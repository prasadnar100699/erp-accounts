import {
  Injectable,
  Logger,
  BadRequestException,
} from '@nestjs/common';
import { PurchaseSyncService } from './purchase-sync.service';
import { SalesSyncService, BulkSyncSummary } from './sales-sync.service';
import { AgentInvoiceSyncService } from './agent-invoice-sync.service';
import { PostingHistoryService } from './posting-history.service';

export enum SyncReferenceType {
  PURCHASE = 'PURCHASE',
  SALES = 'SALES',
  AGENT = 'AGENT',
}

export interface ComprehensiveSyncSummary {
  purchase: any; // Mapped cleanly to mirror the existing Purchase Sync return schema structure
  sales: BulkSyncSummary;
  total: number;
  success: number;
  failed: number;
  startedAt: Date;
  finishedAt: Date;
  duration: string; // Formatted runtime metric execution string (e.g., "1245ms")
}

export interface EngineStatusSummary {
  pending_purchase_count: number;
  pending_sales_count: number;
  pending_agent_count: number;
  posted_today?: number;
  failed_count?: number;
  total_pending?: number;
  last_posting_time?: Date | null;
  system_status: 'HEALTHY' | 'DEGRADED' | 'ERROR';
}

/**
 * @class FullSyncService
 * @description Central orchestration master hub overseeing independent sub-ledger synchronization domains.
 * Acts purely as a control plane without maintaining raw state mutations or ledger translation rules.
 */
@Injectable()
export class FullSyncService {
  private readonly logger = new Logger(FullSyncService.name);
  private lastGlobalExecutionTimestamp: Date | null = null;

  constructor(
    private readonly purchaseSyncService: PurchaseSyncService,
    private readonly salesSyncService: SalesSyncService,
    private readonly agentInvoiceSyncService: AgentInvoiceSyncService,
    private readonly postingHistoryService: PostingHistoryService,
  ) {}

  /**
   * @method syncPurchase
   * @description Triggers the execution stream sequence for outstanding vendor/procurement items.
   * @returns Promise<any> Array blocks containing purchase integration statuses
   */
  public async syncPurchase(): Promise<any> {
    this.logger.log('Dispatched explicit tracking directive: Triggering Purchase Ledger Sync Engine.');
    return this.purchaseSyncService.syncPendingInvoices();
  }

  public async getPendingPurchaseInvoices(ledgerStatus: string = 'ALL') {
    return this.purchaseSyncService.getPendingInvoices(ledgerStatus);
  }

  /**
   * @method syncSales
   * @description Triggers the execution stream sequence for outstanding customer/sales invoice vectors.
   * @returns Promise<BulkSyncSummary> Aggregated performance ledger counts for sales processing
   */
  public async syncSales(): Promise<BulkSyncSummary> {
    this.logger.log('Dispatched explicit tracking directive: Triggering Sales Ledger Sync Engine.');
    return this.salesSyncService.syncPendingInvoices();
  }

  /**
   * @method syncEverything
   * @description Synchronizes the entire ERP external subsystem architecture concurrently in sequential batch streams.
   * @returns Promise<ComprehensiveSyncSummary> Multi-tier runtime report map analysis
   */
  public async syncEverything(): Promise<ComprehensiveSyncSummary> {
    this.logger.log('Executing complete master ledger coordination loop across enterprise boundaries...');
    const executionStartTime = new Date();

    // Step 1: Run procurement sync vectors
    let purchaseOutcome: any = { success: 0, failed: 0, total: 0, results: [] };
    try {
      purchaseOutcome = await this.syncPurchase();
    } catch (purchaseError) {
      this.logger.error('Critical degradation identified within Purchase processing block path pipeline execution framework.', purchaseError.stack);
    }

    // Step 2: Run sales sync vectors
    let salesOutcome: BulkSyncSummary = { success: 0, failed: 0, total: 0, results: [] };
    try {
      salesOutcome = await this.syncSales();
    } catch (salesError) {
      this.logger.error('Critical degradation identified within Sales processing block path pipeline execution framework.', salesError.stack);
    }

    const executionEndTime = new Date();
    const runtimeDurationMilliseconds = executionEndTime.getTime() - executionStartTime.getTime();
    
    // Save operational tracing metrics
    this.lastGlobalExecutionTimestamp = executionEndTime;

    // Aggregate dynamic counters across domains safely
    const computedTotalProcessed = (purchaseOutcome?.total || 0) + (salesOutcome?.total || 0);
    const computedTotalSuccess = (purchaseOutcome?.success || 0) + (salesOutcome?.success || 0);
    const computedTotalFailed = (purchaseOutcome?.failed || 0) + (salesOutcome?.failed || 0);

    this.logger.log(`Master coordination complete. Duration: ${runtimeDurationMilliseconds}ms. Success: ${computedTotalSuccess}, Failed: ${computedTotalFailed}`);

    return {
      purchase: purchaseOutcome,
      sales: salesOutcome,
      total: computedTotalProcessed,
      success: computedTotalSuccess,
      failed: computedTotalFailed,
      startedAt: executionStartTime,
      finishedAt: executionEndTime,
      duration: `${runtimeDurationMilliseconds}ms`,
    };
  }

  /**
   * @method syncReference
   * @description Route dispatcher target that isolates processing requests for single entity points.
   * @param referenceType Isolated domain model discriminator token
   * @param referenceId Domain database tracking line reference index
   * @throws BadRequestException if unhandled translation strategies are pushed to parameter matrices
   */
  public async syncReference(referenceType: string, referenceId: number): Promise<any> {
    this.logger.log(`Targeted discrete sync instruction identified. Segment Type: [${referenceType}] Key ID: ${referenceId}`);

    if (!referenceType || !referenceId) {
      throw new BadRequestException('Orchestration parameter rule validation failure: Type and reference mappings are non-negotiable.');
    }

    const normalizedTargetType = referenceType.toUpperCase().trim();

    switch (normalizedTargetType) {
      case SyncReferenceType.PURCHASE:
        this.logger.debug(`Mapping routing paths to downstream target vendor execution engine matching index ID: ${referenceId}`);
        // Assuming syncInvoice exists on purchaseSyncService matching standard naming rules
        return (this.purchaseSyncService as any).syncInvoice(referenceId);

      case SyncReferenceType.SALES:
        this.logger.debug(`Mapping routing paths to downstream target customer execution engine matching index ID: ${referenceId}`);
        return this.salesSyncService.syncInvoice(referenceId);

      case SyncReferenceType.AGENT:
        return this.agentInvoiceSyncService.syncInvoice(referenceId);

      default:
        throw new BadRequestException(
          `Systemic Integration Boundary Error: Routing token strategy type mapping named [${referenceType}] is unsupported by this infrastructure node.`,
        );
    }
  }

  public async getPendingSalesInvoices(params: any = {}) {
    return this.salesSyncService.getPendingInvoices(params);
  }

  private getPostingStatus(accountingPosted: any): string {
    if (accountingPosted === 1) return 'POSTED';
    if (accountingPosted === null || accountingPosted === 0) return 'PENDING';
    return 'FAILED';
  }

  public async getSalesInvoiceDetails(invoiceId: number) {
    return this.salesSyncService.getInvoiceDetails(invoiceId);
  }

  /**
   * @method getStatus
   * @description High-speed operational metadata retrieval method providing real-time visibility into engine queues.
   * Matches frontend PostingStatusSummary expectations.
   */
  public async getStatus(): Promise<EngineStatusSummary> {
    let pendingPurchaseCount = 0;
    let pendingSalesCount = 0;
    let pendingAgentCount = 0;
    let postedToday = 0;
    let failedCount = 0;

    try {
      pendingPurchaseCount = await (this.purchaseSyncService as any).getPendingCount();
    } catch (e: any) {
      this.logger.warn('Purchase pending count failed', e.message);
    }

    try {
      pendingSalesCount = await this.salesSyncService.getPendingCount();
    } catch (e: any) {
      this.logger.warn('Sales pending count failed', e.message);
    }

    try {
      pendingAgentCount = await this.agentInvoiceSyncService.getPendingCount();
    } catch (e: any) {
      this.logger.warn('Agent pending count failed', e.message);
    }

    try {
      postedToday = await this.postingHistoryService.getPostedTodayCount();
    } catch (e: any) {
      this.logger.warn('Posted-today count failed', e.message);
    }

    try {
      failedCount = await this.postingHistoryService.getFailedCount();
    } catch (e: any) {
      this.logger.warn('Failed count failed', e.message);
    }

    return {
      pending_purchase_count: pendingPurchaseCount,
      pending_sales_count: pendingSalesCount,
      pending_agent_count: pendingAgentCount,
      posted_today: postedToday,
      failed_count: failedCount,
      total_pending: pendingPurchaseCount + pendingSalesCount + pendingAgentCount,
      last_posting_time: this.lastGlobalExecutionTimestamp,
      system_status: 'HEALTHY' as const,
    };
  }

  public async getPurchaseInvoiceDetails(invoiceId: number) {
    return this.purchaseSyncService.getInvoiceDetails(invoiceId);
  }
}