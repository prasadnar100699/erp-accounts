// src/modules/accounting/ar/repositories/ar-customer.repository.ts

import { Injectable, Logger, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { InjectDataSource } from '@nestjs/typeorm';
import { ARCustomerQueryDto } from '../dto/ar-customer-query.dto';
import { ARCustomerResponseDto, PaginatedARCustomersResponse } from '../dto/ar-customer-response.dto';
import { ARCustomerDetailResponseDto, DebtorDetailDto, CustomerInvoiceItemDto } from '../dto/ar-customer-detail-response.dto';
import { FiscalPeriodService } from '../../fiscal-period/services/fiscal-period.service';
import { notCashPaymentModeSql } from '../utils/payment-mode.util';
import { addDaysToDateOnly, formatDatabaseDateOnly } from '../../../../common/date/date-only.util';


@Injectable()
export class ARCustomerRepository {
  private readonly logger = new Logger(ARCustomerRepository.name);

  constructor(
    @InjectDataSource() // Default = Accounts DB
    private readonly accountsDataSource: DataSource,

    @InjectDataSource('sales') // Sales Database
    private readonly salesDataSource: DataSource,

    private readonly fiscalPeriodService: FiscalPeriodService,
  ) {}

  // ====================== LIST CUSTOMERS ======================
  async listCustomers(dto: ARCustomerQueryDto): Promise<PaginatedARCustomersResponse> {
    try {
      const search = dto.search?.trim();

      const where: string[] = [];
      const params: any[] = [];

      // Search directly from client_master
      if (search) {
        where.push(`(
          cm.client_name LIKE ?
          OR CAST(cm.client_id AS CHAR) LIKE ?
        )`);

        const keyword = `%${search}%`;
        params.push(keyword, keyword);
      }

      // Do not filter active_status or require a sales invoice.
      const whereSql = where.length
        ? `WHERE ${where.join(' AND ')}`
        : '';

      const countRows = await this.salesDataSource.query(
        `
          SELECT COUNT(*) AS total
          FROM client_master cm
          ${whereSql}
        `,
        params,
      );

      const total = Number(countRows[0]?.total ?? 0);

      const rows = await this.salesDataSource.query(
        `
          SELECT
            cm.client_id,
            cm.client_name,
            cm.client_type,
            cm.active_status,
            cm.credit_amount,
            cm.credit_limit,
            cm.credit_period,
            cm.client_address,
            cm.nif_no
          FROM client_master cm
          ${whereSql}
          ORDER BY cm.client_name ASC, cm.client_id ASC
        `,
        params,
      );

      const clientIds = rows.map((row: any) => Number(row.client_id));
      const parkedAmounts = await this.loadParkedAmounts(clientIds);

      const data: ARCustomerResponseDto[] = rows.map((row: any) => {
        const id = Number(row.client_id);
        const parked = parkedAmounts.get(id) || {};

        return {
          id,
          name: row.client_name || 'Unknown',
          code: String(id).padStart(6, '0'),
          creditLimit: Number(row.credit_amount || 0),
          totalOutstanding: 0,
          openInvoices: 0,
          hasOverdue: false,
          overdueStatus: 'NO',
          currency: 'BIF',
          debitTotal: 0,
          creditTotal: 0,
          advance_amount: Number(parked.advance_amount || 0),
          on_account_amount: Number(parked.on_account_amount || 0),
          unallocated_amount: Number(parked.unallocated_amount || 0),
          type: row.client_type || 'Debtor',
        };
      });

      return { total, data };
    } catch (error: any) {
      this.logger.error(
        `Error listing customers: ${error.message}`,
        error.stack,
      );
      throw new InternalServerErrorException('Failed to load customers');
    }
  }

  private async loadCustomersWithAggregatesFromSales(
    dto: ARCustomerQueryDto,
    allowedClientIds?: number[],
  ) {
    let sql = `
      SELECT
        cm.client_id,
        cm.client_name,
        COALESCE(cm.credit_amount, 0) AS credit_amount,
        cm.credit_period,
        SUM(COALESCE(sh.final_total, 0)) AS total_debit,
        SUM(COALESCE(sh.received_amount, 0)) AS total_credit,
        SUM(GREATEST(COALESCE(sh.final_total, 0) - COALESCE(sh.received_amount, 0), 0)) AS total_outstanding,
        SUM(CASE
              WHEN (COALESCE(sh.final_total, 0) - COALESCE(sh.received_amount, 0)) > 0
               AND COALESCE(sh.payment_status, 'UNPAID') NOT IN ('PAID', 'RECEIVED')
              THEN 1 ELSE 0
            END) AS open_invoices
      FROM client_master cm
      INNER JOIN sales_head sh ON cm.client_id = sh.client_id
      WHERE sh.approval_status IN ('Approved', 'APPROVED')
        AND ${notCashPaymentModeSql('sh')}
    `;

    const params: any[] = [];

    if (allowedClientIds && allowedClientIds.length > 0) {
      sql += ` AND cm.client_id IN (?)`;
      params.push(allowedClientIds);
    }

    if (dto.search) {
      sql += ` AND (cm.client_name LIKE ? OR CAST(cm.client_id AS CHAR) LIKE ?)`;
      const wildcard = `%${dto.search}%`;
      params.push(wildcard, wildcard);
    }

    sql += `
      GROUP BY cm.client_id, cm.client_name, cm.credit_amount, cm.credit_period
    `;

    // HAVING conditions for aggregate filters
    const havingClauses: string[] = [];

    switch (dto.status) {
      case 'outstanding':
        havingClauses.push(`total_outstanding > 0`);
        break;
      case 'open_invoices':
        havingClauses.push(`open_invoices > 0`);
        break;
      case 'settled':
        havingClauses.push(`total_outstanding <= 0`);
        break;
      case 'over_limit':
        havingClauses.push(`credit_amount > 0 AND total_outstanding > credit_amount`);
        break;
    }

    if (dto.min_outstanding !== undefined && dto.min_outstanding > 0) {
      havingClauses.push(`total_outstanding >= ?`);
      params.push(Number(dto.min_outstanding));
    }

    if (havingClauses.length > 0) {
      sql += ` HAVING ${havingClauses.join(' AND ')}`;
    }

    // Total count (before ORDER BY / LIMIT)
    const countSql = `SELECT COUNT(*) AS total FROM (${sql}) AS sub`;
    const countResult = await this.salesDataSource.query(countSql, params);
    const total = Number(countResult[0]?.total || 0);

    // Safe server-side ORDER BY mapping
    const sortColumnMap: Record<string, string> = {
      name: 'cm.client_name',
      outstanding: 'total_outstanding',
      debit: 'total_debit',
      credit: 'total_credit',
      credit_limit: 'credit_amount',
      open_invoices: 'open_invoices',
    };
    const sortCol = sortColumnMap[dto.sort_by || 'name'] || 'cm.client_name';
    const sortDir = dto.sort_order === 'desc' ? 'DESC' : 'ASC';

    sql += ` ORDER BY ${sortCol} ${sortDir}, cm.client_name ASC`;

    const data = await this.salesDataSource.query(sql, params);

    return { data, total };
  }

  private async resolveFiscalPeriodDates(fiscalPeriodId?: number) {
    if (!fiscalPeriodId) return { startDate: null, endDate: null };
    const period = await this.fiscalPeriodService.getFiscalPeriodById(fiscalPeriodId);
    return {
      startDate: period?.start_date ? new Date(period.start_date) : null,
      endDate: period?.end_date ? new Date(period.end_date) : null,
    };
  }

  private async loadBaseCustomers(dto: ARCustomerQueryDto, startDate?: Date | null, endDate?: Date | null) {
    let sql = `
      SELECT
        cm.client_id,
        cm.client_name,
        COALESCE(cm.credit_amount, 0) AS credit_amount,
        cm.credit_period,
        SUM(COALESCE(sh.final_total, 0)) AS total_debit,
        SUM(COALESCE(sh.received_amount, 0)) AS total_credit,
        SUM(GREATEST(COALESCE(sh.final_total, 0) - COALESCE(sh.received_amount, 0), 0)) AS total_outstanding,
        SUM(CASE 
              WHEN (COALESCE(sh.final_total, 0) - COALESCE(sh.received_amount, 0)) > 0 
              AND COALESCE(sh.payment_status, '') NOT IN ('PAID', 'RECEIVED')
              THEN 1 ELSE 0 
            END) AS open_invoices
      FROM client_master cm
      INNER JOIN sales_head sh ON cm.client_id = sh.client_id
      WHERE sh.approval_status IN ('Approved', 'APPROVED')   -- Note: both cases
        AND ${notCashPaymentModeSql('sh')}
    `;

    const params: any[] = [];

    if (dto.search) {
      sql += ` AND (cm.client_name LIKE ? OR CAST(cm.client_id AS CHAR) LIKE ?)`;
      const wildcard = `%${dto.search}%`;
      params.push(wildcard, wildcard);
    }

    if (startDate && endDate) {
      sql += ` AND sh.invoice_date >= ? AND sh.invoice_date <= ?`;
      params.push(startDate, endDate);
    }

    sql += `
      GROUP BY cm.client_id, cm.client_name, cm.credit_amount, cm.credit_period
      HAVING open_invoices > 0 OR total_outstanding > 0   -- Optional: show only clients with activity
    `;

    // Count query
    const countSql = `SELECT COUNT(*) as total FROM (${sql}) AS sub`;
    const countResult = await this.salesDataSource.query(countSql, params);
    const total = Number(countResult[0]?.total || 0);

    // Data query
    const dataSql = sql.replace(/HAVING.*$/, '') + ` ORDER BY cm.client_name ASC`;
    const data = await this.salesDataSource.query(dataSql, params);

    return { data, total };
  }

  private async loadAggregatesFromAccountsDb(
    clientIds: number[],
    startDate?: Date | null,
    endDate?: Date | null,
  ) {
    if (clientIds.length === 0) return new Map();

    let sql = `
      SELECT 
        client_id,
        COALESCE(SUM(invoice_amount), 0) AS total_debit,
        COALESCE(SUM(received_amount), 0) AS total_credit,
        COALESCE(SUM(outstanding_amount), 0) AS total_outstanding,
        COUNT(*) AS open_invoices
      FROM ar_invoice_state
      WHERE client_id IN (?)
    `;

    const params: any[] = [clientIds];

    if (startDate && endDate) {
      sql += ` AND invoice_date >= ? AND invoice_date <= ?`;
      params.push(startDate, endDate);
    }

    sql += ` GROUP BY client_id`;

    const rows = await this.accountsDataSource.query(sql, params);
    const map = new Map<number, any>();

    for (const row of rows) {
      map.set(Number(row.client_id), {
        total_debit: Number(row.total_debit),
        total_credit: Number(row.total_credit),
        total_outstanding: Number(row.total_outstanding),
        open_invoices: Number(row.open_invoices),
      });
    }
    return map;
  }

  private async loadParkedAmounts(clientIds: number[]) {
    if (clientIds.length === 0) return new Map();
    const query = `
      SELECT client_id, COALESCE(advance_amount,0) as advance_amount,
             COALESCE(on_account_amount,0) as on_account_amount,
             COALESCE(unallocated_amount,0) as unallocated_amount
      FROM ar_debtor_account 
      WHERE client_id IN (?)
    `;
    const rows = await this.accountsDataSource.query(query, [clientIds]);
    const map = new Map();
    rows.forEach(row => map.set(Number(row.client_id), row));
    return map;
  }

  private mergeData(customers: any[], parkedMap: Map<number, any>): ARCustomerResponseDto[] {
    return customers.map((row: any) => {
      const cid = Number(row.client_id);
      const parked = parkedMap.get(cid) || { advance_amount: 0, on_account_amount: 0, unallocated_amount: 0 };

      const totalOutstanding = Number(row.total_outstanding || 0);
      const hasOverdue = totalOutstanding > 0;

      return {
        id: cid,
        name: row.client_name || 'Unknown',
        code: String(cid).padStart(6, '0'),
        creditLimit: Number(row.credit_amount),
        totalOutstanding,
        openInvoices: Number(row.open_invoices || 0),
        hasOverdue,
        overdueStatus: hasOverdue ? 'YES' : 'NO',
        currency: 'BIF',
        debitTotal: Number(row.total_debit || 0),
        creditTotal: Number(row.total_credit || 0),
        advance_amount: Number(parked.advance_amount),
        on_account_amount: Number(parked.on_account_amount),
        unallocated_amount: Number(parked.unallocated_amount),
        type: 'Debtor',
      };
    });
  }

  // ====================== CUSTOMER DETAIL ======================
  async getCustomerDetail(clientId: number, fiscalPeriodId?: number): Promise<ARCustomerDetailResponseDto> {
    const dates = await this.resolveFiscalPeriodDates(fiscalPeriodId);

    // 1. Customer Master
    const custSql = `
      SELECT client_id, client_name, client_address AS address, nif_no AS tax_number,
             COALESCE(credit_amount, 0) AS credit_limit,
             COALESCE(NULLIF(credit_period, ''), '30') AS credit_days,
             COALESCE(client_type, 'General') AS type
      FROM client_master WHERE client_id = ? LIMIT 1
    `;

    const custRows = await this.salesDataSource.query(custSql, [clientId]);
    if (!custRows?.length) throw new NotFoundException(`Customer ${clientId} not found`);

    const cust = custRows[0];
    const creditDays = String(cust.credit_days || '').match(/\d+/) 
                       ? parseInt(String(cust.credit_days).match(/\d+/)![0]) 
                       : 30;

    const debtor: DebtorDetailDto = {
      id: String(cust.client_id),
      name: cust.client_name || 'Unknown',
      customer_code: String(cust.client_id).padStart(6, '0'),
      address: cust.address || 'Not available',
      phone: 'Not available',
      email: 'Not available',
      tax_number: cust.tax_number || '',
      credit_limit: Number(cust.credit_limit),
      credit_days: creditDays,
      type: cust.type || 'General',
      currency: 'BIF',
      outstanding: 0,
      debitTotal: 0,
      creditTotal: 0,
      advance_amount: 0,
      on_account_amount: 0,
      unallocated_amount: 0,
      total_adjusted_amount: 0,
      lastPaymentDate: null,
    };

    // 2. Debtor Account
    const debtorSql = `SELECT * FROM ar_debtor_account WHERE client_id = ? LIMIT 1`;
    const debtorRows = await this.accountsDataSource.query(debtorSql, [clientId]);
    if (debtorRows?.length) {
      const d = debtorRows[0];
      debtor.advance_amount = Number(d.advance_amount || 0);
      debtor.on_account_amount = Number(d.on_account_amount || 0);
      debtor.unallocated_amount = Number(d.unallocated_amount || 0);
      debtor.lastPaymentDate = d.last_payment_date ? new Date(d.last_payment_date).toISOString() : null;
    }

    // 3. Manual Adjustment
    try {
      const adjSql = `SELECT COALESCE(SUM(adjusted_amount), 0) AS total_adjusted FROM ar_manual_adjustments WHERE client_id = ?`;
      const adj = await this.accountsDataSource.query(adjSql, [clientId]);
      debtor.total_adjusted_amount = Number(adj[0]?.total_adjusted || 0);
    } catch (e) {}

    // 4. Invoices from sales_head with fallback dates
    let invoiceSql = `
      SELECT
        sales_inv_id,
        sales_inv_no,
        invoice_date,
        entry_date,
        approve_date,
        COALESCE(final_total, final_amount, 0) AS final_amount,
        COALESCE(received_amount, 0) AS received_amount,
        COALESCE(payment_status, 'UNPAID') AS payment_status
      FROM sales_head 
      WHERE client_id = ?
        AND approval_status IN ('Approved', 'APPROVED')
        AND ${notCashPaymentModeSql('sales_head')}
    `;

    const params: any[] = [clientId];

    if (dates.startDate && dates.endDate) {
      invoiceSql += ` AND COALESCE(invoice_date, entry_date) >= ? AND COALESCE(invoice_date, entry_date) <= ?`;
      params.push(dates.startDate, dates.endDate);
    }

    invoiceSql += ` ORDER BY COALESCE(invoice_date, entry_date) DESC, sales_inv_id DESC`;

    const invoiceRows = await this.salesDataSource.query(invoiceSql, params);

    // Fetch gl_posted flags from ar_invoice_state on the Accounts DB instead —
    // sales_head does not reliably have an `accounting_posted` column across
    // environments, but ar_invoice_state.gl_posted is our own table and is
    // always guaranteed to exist.
    let glPostedMap = new Map<number, boolean>();
    try {
      const sourceIds = invoiceRows.map((r: any) => r.sales_inv_id);
      if (sourceIds.length > 0) {
        const glRows = await this.accountsDataSource.query(
          `SELECT source_invoice_id, gl_posted FROM ar_invoice_state WHERE source_invoice_id IN (?)`,
          [sourceIds],
        );
        glRows.forEach((r: any) => glPostedMap.set(Number(r.source_invoice_id), Number(r.gl_posted) === 1));
      }
    } catch (e) {
      this.logger.warn(`Could not load gl_posted flags for client ${clientId}: ${e.message}`);
    }

    let totalOutstanding = 0;
    let totalDebit = 0;
    let totalCredit = 0;

    const invoices = invoiceRows.map((inv: any) => {
      const final = Number(inv.final_amount || 0);
      const received = Number(inv.received_amount || 0);
      const outstanding = Math.max(0, final - received);

      totalOutstanding += outstanding;
      totalDebit += final;
      totalCredit += received;

      let status = 'NOT RECEIVED';
      if (outstanding <= 0.01) status = 'RECEIVED';
      else if (received > 0) status = 'PARTIALLY RECEIVED';

      // Date fallback logic
      let invoiceDate: string | null = null;
      let dueDate: string | null = null;
      const dateToUse = inv.invoice_date || inv.entry_date || inv.approve_date;

      if (dateToUse) {
        invoiceDate = formatDatabaseDateOnly(dateToUse);
        if (invoiceDate) dueDate = addDaysToDateOnly(invoiceDate, creditDays);
      }

      return {
        id: String(inv.sales_inv_id),
        invoice_state_id: Number(inv.sales_inv_id),
        sales_inv_no: inv.sales_inv_no || `INV-${inv.sales_inv_id}`,
        invoice_date: invoiceDate,
        due_date: dueDate,
        final_amount: final,
        received_amount: received,
        outstanding_amount: outstanding,
        payment_status: status,
        currency: 'BIF',
        is_gl_posted: glPostedMap.get(Number(inv.sales_inv_id)) ?? false,
      };
    });

    debtor.outstanding = totalOutstanding;
    debtor.debitTotal = totalDebit;
    debtor.creditTotal = totalCredit;

    return { debtor, invoices };
  }
}