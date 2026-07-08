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
export class APAuditProvider implements AuditProvider {
  readonly sourceTables = [
    AuditSourceTable.AP_PAYMENTS,
    AuditSourceTable.AP_PAYMENT_AUDIT,
    AuditSourceTable.AP_INVOICE_STATE,
  ];

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async getEvents(filters: AuditFilterDto): Promise<AuditEvent[]> {
    if (filters.module && filters.module !== AuditModule.AP) {
      return [];
    }

    const [invoiceEvents, paymentEvents, statusChangeEvents] = await Promise.all([
      this.getInvoiceEvents(filters),
      this.getPaymentEvents(filters),
      this.getStatusChangeEvents(filters),
    ]);

    return [...invoiceEvents, ...paymentEvents, ...statusChangeEvents];
  }

  private async getInvoiceEvents(filters: AuditFilterDto): Promise<AuditEvent[]> {
    const conditions: string[] = [];
    const params: any[] = [];

    AuditQueryUtil.dateRange('ais.created_at', filters, conditions, params);
    AuditQueryUtil.search(['ais.invoice_number'], filters, conditions, params);

    const where = AuditQueryUtil.buildWhere(conditions);

    const rows = await this.dataSource.query(
      `SELECT ais.id, ais.source_invoice_id, ais.supplier_key, ais.invoice_number,
              ais.invoice_date, ais.currency_code, ais.total_amount,
              ais.outstanding_amount, ais.status, ais.company_key,
              ais.created_at, ais.updated_at
       FROM ap_invoice_state ais
       ${where}
       ORDER BY ais.created_at DESC
       LIMIT 5000`,
      params,
    );

    const events: AuditEvent[] = [];

    for (const row of rows) {
      events.push({
        id: `${AuditSourceTable.AP_INVOICE_STATE}:${row.id}:CREATE`,
        sourceTable: AuditSourceTable.AP_INVOICE_STATE,
        sourceId: row.id,
        timestamp: row.created_at,
        module: AuditModule.AP,
        entityType: AuditEntity.AP_INVOICE,
        entityId: String(row.id),
        action: AuditAction.CREATE,
        status: AuditStatus.SUCCESS,
        referenceNumber: row.invoice_number ?? undefined,
        companyKey: row.company_key ?? undefined,
        userId: undefined,
        remarks: `Invoice ${row.invoice_number ?? ''} (${row.currency_code} ${row.total_amount})`,
        metadata: {
          supplierKey: row.supplier_key,
          status: row.status,
          outstandingAmount: row.outstanding_amount,
        },
      });

      // ap_invoice_state has no dedicated audit trail of its own; an
      // updated_at that has moved past created_at is our only signal that
      // the outstanding balance / status changed after creation.
      if (row.updated_at && row.updated_at.getTime?.() !== row.created_at.getTime?.()) {
        events.push({
          id: `${AuditSourceTable.AP_INVOICE_STATE}:${row.id}:UPDATE`,
          sourceTable: AuditSourceTable.AP_INVOICE_STATE,
          sourceId: row.id,
          timestamp: row.updated_at,
          module: AuditModule.AP,
          entityType: AuditEntity.AP_INVOICE,
          entityId: String(row.id),
          action: AuditAction.UPDATE,
          status: AuditStatus.SUCCESS,
          referenceNumber: row.invoice_number ?? undefined,
          companyKey: row.company_key ?? undefined,
          remarks: `Outstanding updated to ${row.outstanding_amount}`,
        });
      }
    }

    return events;
  }

  private async getPaymentEvents(filters: AuditFilterDto): Promise<AuditEvent[]> {
    const conditions: string[] = [];
    const params: any[] = [];

    AuditQueryUtil.dateRange('ap.created_at', filters, conditions, params);
    AuditQueryUtil.search(
      ['ap.invoice_number', 'ap.reference_no', 'ap.receipt_no', 'ap.cheque_number'],
      filters,
      conditions,
      params,
    );
    AuditQueryUtil.equals('ap.fiscal_period_id', filters.fiscalPeriodId, conditions, params);
    AuditQueryUtil.equals('ap.created_by', filters.userId, conditions, params);

    const where = AuditQueryUtil.buildWhere(conditions);

    const rows = await this.dataSource.query(
      `SELECT ap.id, ap.invoice_number, ap.supplier_key, ap.company_key,
              ap.total_amount, ap.amount_need_to_pay, ap.payment_mode,
              ap.payment_status, ap.reference_no, ap.receipt_no,
              ap.confirmed_by, ap.confirmed_at, ap.created_by, ap.created_at,
              ap.fiscal_period_id, ap.remarks
       FROM ap_payments ap
       ${where}
       ORDER BY ap.created_at DESC
       LIMIT 5000`,
      params,
    );

    const events: AuditEvent[] = [];

    for (const row of rows) {
      const referenceNumber = row.receipt_no || row.reference_no || row.invoice_number;

      events.push({
        id: `${AuditSourceTable.AP_PAYMENTS}:${row.id}:CREATE`,
        sourceTable: AuditSourceTable.AP_PAYMENTS,
        sourceId: row.id,
        timestamp: row.created_at,
        module: AuditModule.AP,
        entityType: AuditEntity.AP_PAYMENT,
        entityId: String(row.id),
        action: AuditAction.CREATE,
        status: this.mapPaymentStatus(row.payment_status),
        referenceNumber,
        companyKey: row.company_key ?? undefined,
        fiscalPeriodId: row.fiscal_period_id ?? undefined,
        userId: row.created_by ?? undefined,
        remarks: row.remarks ?? undefined,
        metadata: {
          paymentMode: row.payment_mode,
          paymentStatus: row.payment_status,
          totalAmount: row.total_amount,
        },
      });

      if (row.confirmed_by && row.confirmed_at) {
        events.push({
          id: `${AuditSourceTable.AP_PAYMENTS}:${row.id}:CONFIRM`,
          sourceTable: AuditSourceTable.AP_PAYMENTS,
          sourceId: row.id,
          timestamp: row.confirmed_at,
          module: AuditModule.AP,
          entityType: AuditEntity.AP_PAYMENT,
          entityId: String(row.id),
          action: AuditAction.CONFIRM,
          status: AuditStatus.SUCCESS,
          referenceNumber,
          companyKey: row.company_key ?? undefined,
          fiscalPeriodId: row.fiscal_period_id ?? undefined,
          userId: row.confirmed_by,
          remarks: row.remarks ?? undefined,
        });
      }
    }

    return events;
  }

  private async getStatusChangeEvents(filters: AuditFilterDto): Promise<AuditEvent[]> {
    const conditions: string[] = [];
    const params: any[] = [];

    AuditQueryUtil.dateRange('apa.performed_at', filters, conditions, params);
    AuditQueryUtil.equals('apa.performed_by', filters.userId, conditions, params);

    const where = AuditQueryUtil.buildWhere(conditions);

    const rows = await this.dataSource.query(
      `SELECT apa.id, apa.payment_id, apa.action, apa.old_status,
              apa.new_status, apa.performed_by, apa.performed_at,
              ap.invoice_number, ap.receipt_no, ap.reference_no, ap.company_key,
              ap.fiscal_period_id
       FROM ap_payment_audit apa
       LEFT JOIN ap_payments ap ON ap.id = apa.payment_id
       ${where}
       ORDER BY apa.performed_at DESC
       LIMIT 5000`,
      params,
    );

    return rows.map(
      (row: any): AuditEvent => ({
        id: `${AuditSourceTable.AP_PAYMENT_AUDIT}:${row.id}:${row.action}`,
        sourceTable: AuditSourceTable.AP_PAYMENT_AUDIT,
        sourceId: row.id,
        timestamp: row.performed_at,
        module: AuditModule.AP,
        entityType: AuditEntity.AP_PAYMENT,
        entityId: String(row.payment_id),
        action: this.mapAuditAction(row.action),
        status: AuditStatus.SUCCESS,
        referenceNumber: row.receipt_no || row.reference_no || row.invoice_number || undefined,
        companyKey: row.company_key ?? undefined,
        fiscalPeriodId: row.fiscal_period_id ?? undefined,
        userId: row.performed_by,
        remarks: `${row.old_status ?? '—'} → ${row.new_status ?? '—'}`,
        metadata: { oldStatus: row.old_status, newStatus: row.new_status },
      }),
    );
  }

  private mapPaymentStatus(status: string): AuditStatus {
    if (!status) return AuditStatus.PENDING;
    if (/fail|reject|bounce/i.test(status)) return AuditStatus.FAILED;
    if (/pending|waiting|created/i.test(status)) return AuditStatus.PENDING;
    return AuditStatus.SUCCESS;
  }

  private mapAuditAction(action: string): AuditAction {
    const normalized = (action || '').toUpperCase();
    if (normalized.includes('CONFIRM')) return AuditAction.CONFIRM;
    if (normalized.includes('CANCEL')) return AuditAction.CANCEL;
    if (normalized.includes('REJECT')) return AuditAction.REJECT;
    if (normalized.includes('APPROVE')) return AuditAction.APPROVE;
    return AuditAction.UPDATE;
  }

  async getDetail(sourceTable: string, sourceId: number): Promise<Record<string, any> | null> {
    if (sourceTable === AuditSourceTable.AP_PAYMENTS) {
      const [payment] = await this.dataSource.query(`SELECT * FROM ap_payments WHERE id = ?`, [
        sourceId,
      ]);

      if (!payment) return null;

      const auditTrail = await this.dataSource.query(
        `SELECT * FROM ap_payment_audit WHERE payment_id = ? ORDER BY performed_at ASC`,
        [sourceId],
      );

      return { payment, auditTrail };
    }

    if (sourceTable === AuditSourceTable.AP_INVOICE_STATE) {
      const [invoiceState] = await this.dataSource.query(
        `SELECT * FROM ap_invoice_state WHERE id = ?`,
        [sourceId],
      );

      return invoiceState ? { invoiceState } : null;
    }

    if (sourceTable === AuditSourceTable.AP_PAYMENT_AUDIT) {
      const [auditRow] = await this.dataSource.query(
        `SELECT * FROM ap_payment_audit WHERE id = ?`,
        [sourceId],
      );

      if (!auditRow) return null;

      const [payment] = await this.dataSource.query(`SELECT * FROM ap_payments WHERE id = ?`, [
        auditRow.payment_id,
      ]);

      return { auditRow, payment };
    }

    return null;
  }
}
