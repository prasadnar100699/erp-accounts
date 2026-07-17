import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { AuditEvent } from '../interfaces/audit-event.interface';
import { AuditProvider } from '../interfaces/audit-provider.interface';
import { AuditFilterDto } from '../dto/audit-filter.dto';

import { AuditModule } from '../enums/audit-module.enum';
import { AuditEntity } from '../enums/audit-entity.enum';
import { AuditAction } from '../enums/audit-action.enum';
import { AuditStatus } from '../enums/audit-status.enum';
import { AuditSourceTable } from '../enums/audit-source-table.enum';

import { AuditQueryUtil } from '../utils/audit-query.util';

@Injectable()
export class ARAuditProvider implements AuditProvider {
  readonly sourceTables = [
    AuditSourceTable.AR_RECEIPTS,
    AuditSourceTable.AR_INVOICE_STATE,
    AuditSourceTable.AR_RECEIPT_ALLOCATION,
    AuditSourceTable.AR_MANUAL_ADJUSTMENTS,
  ];

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async getEvents(filters: AuditFilterDto): Promise<AuditEvent[]> {
    if (filters.module && filters.module !== AuditModule.AR) {
      return [];
    }

    const [receiptEvents, invoiceEvents, allocationEvents, adjustmentEvents] = await Promise.all([
      this.getReceiptEvents(filters),
      this.getInvoiceEvents(filters),
      this.getAllocationEvents(filters),
      this.getAdjustmentEvents(filters),
    ]);

    return [...receiptEvents, ...invoiceEvents, ...allocationEvents, ...adjustmentEvents];
  }

  private async getReceiptEvents(filters: AuditFilterDto): Promise<AuditEvent[]> {
    const conditions: string[] = [];
    const params: any[] = [];

    AuditQueryUtil.dateRange('r.created_at', filters, conditions, params);
    AuditQueryUtil.search(['r.receipt_no', 'r.invoice_no'], filters, conditions, params);
    AuditQueryUtil.equals('r.fiscal_period_id', filters.fiscalPeriodId, conditions, params);

    const where = AuditQueryUtil.buildWhere(conditions);

    const rows = await this.dataSource.query(
      `SELECT r.receipt_id, r.receipt_no, r.invoice_no, r.client_id, r.company_key,
              r.receipt_amount, r.currency_code, r.receipt_mode, r.receipt_status,
              r.fiscal_period_id, r.created_by_id, r.created_at,
              r.confirmed_by_id, r.confirmed_at,
              r.reversed_by_id, r.reversed_at, r.reversal_reason
       FROM ar_receipts r
       ${where}
       ORDER BY r.created_at DESC
       LIMIT 5000`,
      params,
    );

    const events: AuditEvent[] = [];

    for (const row of rows) {
      const referenceNumber = row.receipt_no || row.invoice_no || undefined;

      events.push({
        id: `${AuditSourceTable.AR_RECEIPTS}:${row.receipt_id}:CREATE`,
        sourceTable: AuditSourceTable.AR_RECEIPTS,
        sourceId: row.receipt_id,
        timestamp: row.created_at,
        module: AuditModule.AR,
        entityType: AuditEntity.AR_RECEIPT,
        entityId: String(row.receipt_id),
        action: AuditAction.CREATE,
        status: AuditStatus.SUCCESS,
        referenceNumber,
        companyKey: row.company_key ?? undefined,
        fiscalPeriodId: row.fiscal_period_id ?? undefined,
        userId: row.created_by_id ?? undefined,
        remarks: `${row.currency_code} ${row.receipt_amount} via ${row.receipt_mode}`,
      });

      if (row.confirmed_at) {
        events.push({
          id: `${AuditSourceTable.AR_RECEIPTS}:${row.receipt_id}:CONFIRM`,
          sourceTable: AuditSourceTable.AR_RECEIPTS,
          sourceId: row.receipt_id,
          timestamp: row.confirmed_at,
          module: AuditModule.AR,
          entityType: AuditEntity.AR_RECEIPT,
          entityId: String(row.receipt_id),
          action: AuditAction.CONFIRM,
          status: AuditStatus.SUCCESS,
          referenceNumber,
          companyKey: row.company_key ?? undefined,
          fiscalPeriodId: row.fiscal_period_id ?? undefined,
          userId: row.confirmed_by_id ?? undefined,
        });
      }

      if (row.reversed_at) {
        events.push({
          id: `${AuditSourceTable.AR_RECEIPTS}:${row.receipt_id}:REVERSE`,
          sourceTable: AuditSourceTable.AR_RECEIPTS,
          sourceId: row.receipt_id,
          timestamp: row.reversed_at,
          module: AuditModule.AR,
          entityType: AuditEntity.AR_RECEIPT,
          entityId: String(row.receipt_id),
          action: AuditAction.REVERSE,
          status: AuditStatus.WARNING,
          referenceNumber,
          companyKey: row.company_key ?? undefined,
          fiscalPeriodId: row.fiscal_period_id ?? undefined,
          userId: row.reversed_by_id ?? undefined,
          remarks: row.reversal_reason ?? undefined,
        });
      }
    }

    return events;
  }

  private async getInvoiceEvents(filters: AuditFilterDto): Promise<AuditEvent[]> {
    const conditions: string[] = [];
    const params: any[] = [];

    AuditQueryUtil.dateRange('ais.created_at', filters, conditions, params);
    AuditQueryUtil.search(['ais.invoice_no'], filters, conditions, params);

    const where = AuditQueryUtil.buildWhere(conditions);

    const rows = await this.dataSource.query(
      `SELECT ais.invoice_state_id, ais.invoice_no, ais.client_id, ais.company_key,
              ais.invoice_amount, ais.outstanding_amount, ais.payment_status,
              ais.currency_code, ais.gl_posted, ais.created_at, ais.updated_at
       FROM ar_invoice_state ais
       ${where}
       ORDER BY ais.created_at DESC
       LIMIT 5000`,
      params,
    );

    const events: AuditEvent[] = [];

    for (const row of rows) {
      events.push({
        id: `${AuditSourceTable.AR_INVOICE_STATE}:${row.invoice_state_id}:CREATE`,
        sourceTable: AuditSourceTable.AR_INVOICE_STATE,
        sourceId: row.invoice_state_id,
        timestamp: row.created_at,
        module: AuditModule.AR,
        entityType: AuditEntity.AR_INVOICE,
        entityId: String(row.invoice_state_id),
        action: AuditAction.CREATE,
        status: AuditStatus.SUCCESS,
        referenceNumber: row.invoice_no ?? undefined,
        companyKey: row.company_key ?? undefined,
        remarks: `${row.currency_code} ${row.invoice_amount}`,
        metadata: { paymentStatus: row.payment_status },
      });

      // outstanding_amount hitting zero (fully collected) is our signal
      // for an "Invoice Closed" event — there's no dedicated closed flag.
      if (Number(row.outstanding_amount) === 0 && row.updated_at) {
        events.push({
          id: `${AuditSourceTable.AR_INVOICE_STATE}:${row.invoice_state_id}:CLOSE`,
          sourceTable: AuditSourceTable.AR_INVOICE_STATE,
          sourceId: row.invoice_state_id,
          timestamp: row.updated_at,
          module: AuditModule.AR,
          entityType: AuditEntity.AR_INVOICE,
          entityId: String(row.invoice_state_id),
          action: AuditAction.UPDATE,
          status: AuditStatus.SUCCESS,
          referenceNumber: row.invoice_no ?? undefined,
          companyKey: row.company_key ?? undefined,
          remarks: 'Invoice fully collected',
        });
      }
    }

    return events;
  }

  private async getAllocationEvents(filters: AuditFilterDto): Promise<AuditEvent[]> {
    const conditions: string[] = [];
    const params: any[] = [];

    // Use created_at instead of updated_at
    AuditQueryUtil.dateRange(
        'r.created_at',
        filters,
        conditions,
        params,
    );
    AuditQueryUtil.equals('a.fiscal_period_id', filters.fiscalPeriodId, conditions, params);

    const where = AuditQueryUtil.buildWhere(conditions);

    const rows = await this.dataSource.query(
      `SELECT
          a.id,
          a.receipt_id,
          a.invoice_state_id,
          a.allocated_amount,
          r.created_at,
          r.receipt_no,
          r.company_key,
          r.fiscal_period_id
      FROM ar_receipt_allocation a
      LEFT JOIN ar_receipts r
        ON r.receipt_id = a.receipt_id
      ${where}
      ORDER BY r.created_at DESC
      LIMIT 5000`,
      params,
    );

    const events: AuditEvent[] = [];

    for (const row of rows) {
      events.push({
        id: `${AuditSourceTable.AR_RECEIPT_ALLOCATION}:${row.id}:ALLOCATE`,
        sourceTable: AuditSourceTable.AR_RECEIPT_ALLOCATION,
        sourceId: row.id,
        timestamp: row.created_at,
        module: AuditModule.AR,
        entityType: AuditEntity.AR_ADJUSTMENT,
        entityId: String(row.id),
        action: AuditAction.UPDATE,
        status: AuditStatus.SUCCESS,
        referenceNumber: row.receipt_no ?? undefined,
        companyKey: row.company_key ?? undefined,
        fiscalPeriodId: row.fiscal_period_id ?? undefined,
        remarks: `Allocated ${row.allocated_amount} to invoice`,
        metadata: {
          receiptId: row.receipt_id,
          invoiceStateId: row.invoice_state_id,
          allocatedAmount: row.allocated_amount,
        },
      });
    }

    return events;
  }

  private async getAdjustmentEvents(filters: AuditFilterDto): Promise<AuditEvent[]> {
    const conditions: string[] = [];
    const params: any[] = [];

    AuditQueryUtil.dateRange('adj.created_at', filters, conditions, params);
    AuditQueryUtil.equals('adj.fiscal_period_id', filters.fiscalPeriodId, conditions, params);
    AuditQueryUtil.search(['adj.remarks'], filters, conditions, params);

    const where = AuditQueryUtil.buildWhere(conditions);

    const rows = await this.dataSource.query(
      `SELECT adj.id, adj.client_id, adj.company_key, adj.adjusted_amount,
              adj.from_type, adj.to_invoice_state_id, adj.adjustment_date,
              adj.remarks, adj.created_by, adj.created_at, adj.fiscal_period_id
       FROM ar_manual_adjustments adj
       ${where}
       ORDER BY adj.created_at DESC
       LIMIT 5000`,
      params,
    );

    return rows.map(
      (row: any): AuditEvent => ({
        id: `${AuditSourceTable.AR_MANUAL_ADJUSTMENTS}:${row.id}:CREATE`,
        sourceTable: AuditSourceTable.AR_MANUAL_ADJUSTMENTS,
        sourceId: row.id,
        timestamp: row.created_at,
        module: AuditModule.AR,
        entityType: AuditEntity.AR_ADJUSTMENT,
        entityId: String(row.to_invoice_state_id),
        action: AuditAction.UPDATE,
        status: AuditStatus.SUCCESS,
        companyKey: row.company_key ?? undefined,
        fiscalPeriodId: row.fiscal_period_id ?? undefined,
        remarks: row.remarks || `Adjustment of ${row.adjusted_amount} from ${row.from_type}`,
        metadata: { createdBy: row.created_by },
      }),
    );
  }

  async getDetail(sourceTable: string, sourceId: number): Promise<Record<string, any> | null> {
    if (sourceTable === AuditSourceTable.AR_RECEIPTS) {
      const [receipt] = await this.dataSource.query(
        `SELECT * FROM ar_receipts WHERE receipt_id = ?`,
        [sourceId],
      );

      if (!receipt) return null;

      const [allocations, paymentDetails] = await Promise.all([
        this.dataSource.query(`SELECT * FROM ar_receipt_allocation WHERE receipt_id = ?`, [
          sourceId,
        ]),
        this.dataSource.query(`SELECT * FROM ar_receipt_payment_details WHERE receipt_id = ?`, [
          sourceId,
        ]),
      ]);

      return { receipt, allocations, paymentDetails: paymentDetails[0] ?? null };
    }

    if (sourceTable === AuditSourceTable.AR_INVOICE_STATE) {
      const [invoiceState] = await this.dataSource.query(
        `SELECT * FROM ar_invoice_state WHERE invoice_state_id = ?`,
        [sourceId],
      );

      return invoiceState ? { invoiceState } : null;
    }

    if (sourceTable === AuditSourceTable.AR_RECEIPT_ALLOCATION) {
      const [allocation] = await this.dataSource.query(
        `SELECT * FROM ar_receipt_allocation WHERE id = ?`,
        [sourceId],
      );

      return allocation ? { allocation } : null;
    }

    if (sourceTable === AuditSourceTable.AR_MANUAL_ADJUSTMENTS) {
      const [adjustment] = await this.dataSource.query(
        `SELECT * FROM ar_manual_adjustments WHERE id = ?`,
        [sourceId],
      );

      return adjustment ? { adjustment } : null;
    }

    return null;
  }
}
