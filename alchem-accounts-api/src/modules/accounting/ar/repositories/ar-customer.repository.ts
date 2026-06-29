// src/modules/accounting/ar/repositories/ar-customer.repository.ts

import { Injectable, Logger, InternalServerErrorException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { InjectDataSource } from '@nestjs/typeorm';
import { ARCustomerQueryDto } from '../dto/ar-customer-query.dto';
import { ARCustomerResponseDto, PaginatedARCustomersResponse } from '../dto/ar-customer-response.dto';
import { FiscalPeriodService } from '../../fiscal-period/services/fiscal-period.service';
import { 
  ARCustomerDetailResponseDto, 
  DebtorDetailDto, 
  CustomerInvoiceItemDto 
} from '../dto/ar-customer-detail-response.dto';
enum SalesApprovalStatus {
  APPROVED = 'Approved',
}

@Injectable()
export class ARCustomerRepository {
  private readonly logger = new Logger(ARCustomerRepository.name);

  constructor(
    // Default connection -> Accounts Database (ar_invoice_state, ar_debtor_account)
    private readonly defaultDataSource: DataSource,
    
    // Named connection -> Sales Database (client_master, sales_head)
    @InjectDataSource('sales')
    private readonly salesDataSource: DataSource,
    
    private readonly fiscalPeriodService: FiscalPeriodService,
  ) {}

  async listCustomers(dto: ARCustomerQueryDto): Promise<PaginatedARCustomersResponse> {
    try {
      // Step 1: Resolve Fiscal Date Range Boundaries (Accounts DB metadata)
      const dates = await this.resolveFiscalPeriodDates(dto.fiscal_period_id);

      // Step 2: Extract active customer master profiles directly from Sales DB
      const { data: customers, total } = await this.loadCustomersFromSalesDb(dto, dates.startDate, dates.endDate);
      if (customers.length === 0) {
        return { total, data: [] };
      }

      const clientIds = customers.map(c => Number(c.client_id));

      // Step 3 & 4: Fetch financial metrics and sub-ledgers in parallel (Accounts DB)
      const [invoiceAggs, parkedAmounts] = await Promise.all([
        this.loadInvoiceAggregatesFromAccountsDb(clientIds, dates.startDate, dates.endDate),
        this.loadParkedAmountsFromAccountsDb(clientIds),
      ]);

      // Step 5: Merge the datasets seamlessly in memory
      const mergedData = this.mergeCustomerData(customers, invoiceAggs, parkedAmounts);

      return { total, data: mergedData };
    } catch (error: any) {
      this.logger.error(`Read-Model Generation Fault inside ARCustomerRepository: ${error.message}`);
      throw new InternalServerErrorException(`Failed to aggregate operational customer balances.`);
    }
  }

  private async resolveFiscalPeriodDates(fiscalPeriodId?: number): Promise<{ startDate?: Date; endDate?: Date }> {
    if (!fiscalPeriodId) return {};
    try {
      const serviceAsAny = this.fiscalPeriodService as any;
      const period = typeof serviceAsAny.getFiscalPeriodById === 'function'
        ? await serviceAsAny.getFiscalPeriodById(fiscalPeriodId)
        : await serviceAsAny.findOne?.(fiscalPeriodId);

      if (!period) return {};
      return {
        startDate: period.start_date ? new Date(period.start_date) : undefined,
        endDate: period.end_date ? new Date(period.end_date) : undefined,
      };
    } catch {
      return {};
    }
  }

  /**
   * Step 2: Primary Data Fetcher from the Sales Database.
   * Pulls everything from client_master + sales_head, but filters by active status in Accounts DB.
   */
  private async loadCustomersFromSalesDb(dto: ARCustomerQueryDto, startDate?: Date, endDate?: Date): Promise<{ data: any[]; total: number }> {
    // 1. Target sub-query to capture only customer IDs with unpaid balance inside Accounts DB
    let activeIdsQuery = `
      SELECT DISTINCT client_id 
      FROM ar_invoice_state 
      WHERE outstanding_amount > 0 AND payment_status != 'PAID'
    `;
    const accountsParams: any[] = [];
    
    if (startDate && endDate) {
      activeIdsQuery += ` AND invoice_date >= ? AND invoice_date <= ?`;
      accountsParams.push(startDate, endDate);
    }

    const activeClientRows = await this.defaultDataSource.query(activeIdsQuery, accountsParams);
    const activeClientIds = activeClientRows.map((r: any) => Number(r.client_id));

    // Fast return if there's no outstanding debt across the system
    if (activeClientIds.length === 0) {
      return { data: [], total: 0 };
    }

    // 2. Fetch descriptive profiles directly from sales_head and client_master
    let baseSql = `
      SELECT DISTINCT
        cm.client_id,
        cm.client_name,
        COALESCE(cm.credit_amount, 0) AS credit_amount,
        cm.credit_period
      FROM client_master cm
      INNER JOIN sales_head sh ON cm.client_id = sh.client_id
      WHERE sh.approval_status = ? 
        AND cm.client_id IN (?)
    `;

    const salesParams: any[] = [SalesApprovalStatus.APPROVED, activeClientIds];

    if (dto.search) {
      baseSql += ` AND (cm.client_name LIKE ? OR cm.client_id LIKE ?)`;
      const searchWildcard = `%${dto.search}%`;
      salesParams.push(searchWildcard, searchWildcard);
    }

    // Get total count matching your query constraints for valid pagination responses
    const countQuery = `SELECT COUNT(*) as total FROM (${baseSql}) AS sub`;
    const countResult = await this.salesDataSource.query(countQuery, salesParams);
    const total = Number(countResult[0]?.total || 0);

    // Apply pagination sorting
    const dataQuery = baseSql + ` ORDER BY cm.client_name ASC LIMIT ? OFFSET ?`;
    const data = await this.salesDataSource.query(dataQuery, [...salesParams, dto.limit, dto.skip]);

    return { data, total };
  }

  /**
   * Step 3: Financial Aggregates from Accounts Database
   */
  private async loadInvoiceAggregatesFromAccountsDb(clientIds: number[], startDate?: Date, endDate?: Date): Promise<Map<number, any>> {
    const aggregateMap = new Map<number, any>();
    if (clientIds.length === 0) return aggregateMap;

    let query = `
      SELECT 
        ais.client_id,
        COALESCE(SUM(ais.invoice_amount), 0) AS total_debit,
        COALESCE(SUM(ais.received_amount), 0) AS total_credit,
        COALESCE(SUM(ais.outstanding_amount), 0) AS total_outstanding,
        COUNT(*) AS open_invoices
      FROM ar_invoice_state ais
      WHERE ais.client_id IN (?)
    `;

    const parameters: any[] = [clientIds];

    if (startDate && endDate) {
      query += ` AND ais.invoice_date >= ? AND ais.invoice_date <= ?`;
      parameters.push(startDate, endDate);
    }

    query += ` GROUP BY ais.client_id`;

    const rows = await this.defaultDataSource.query(query, parameters);
    for (const row of rows) {
      aggregateMap.set(Number(row.client_id), row);
    }
    return aggregateMap;
  }

  /**
   * Step 4: Parked Subledger Values from Accounts Database
   */
  private async loadParkedAmountsFromAccountsDb(clientIds: number[]): Promise<Map<number, any>> {
    const parkedMap = new Map<number, any>();
    if (clientIds.length === 0) return parkedMap;

    const query = `
      SELECT 
        client_id,
        COALESCE(advance_amount, 0) AS advance_amount,
        COALESCE(on_account_amount, 0) AS on_account_amount,
        COALESCE(unallocated_amount, 0) AS unallocated_amount
      FROM ar_debtor_account
      WHERE client_id IN (?)
    `;

    const rows = await this.defaultDataSource.query(query, [clientIds]);
    for (const row of rows) {
      parkedMap.set(Number(row.client_id), row);
    }
    return parkedMap;
  }

  /**
   * Step 5: Merge everything in-memory safely mapping back numerical fields
   */
  private mergeCustomerData(customers: any[], invoiceAggs: Map<number, any>, parkedAmounts: Map<number, any>): ARCustomerResponseDto[] {
    return customers.map(row => {
      const cid = Number(row.client_id);
      
      const ar = invoiceAggs.get(cid) || { total_debit: 0, total_credit: 0, total_outstanding: 0, open_invoices: 0 };
      const parked = parkedAmounts.get(cid) || { advance_amount: 0, on_account_amount: 0, unallocated_amount: 0 };

      const totalOutstanding = Number(ar.total_outstanding);
      const hasOverdue = totalOutstanding > 0; // TODO: Add aging logic calculations later

      return {
        id: cid,
        name: row.client_name || 'Unknown',
        code: String(cid).padStart(6, '0'),
        creditLimit: Number(row.credit_amount),
        totalOutstanding,
        openInvoices: Number(ar.open_invoices),
        hasOverdue,
        overdueStatus: hasOverdue ? 'YES' : 'NO',
        currency: 'USD',
        debitTotal: Number(ar.total_debit),
        creditTotal: Number(ar.total_credit),
        advance_amount: Number(parked.advance_amount),
        on_account_amount: Number(parked.on_account_amount),
        unallocated_amount: Number(parked.unallocated_amount),
        type: 'Debtor',
      };
    });
  }

  async getCustomerDetail(
    clientId: number,
    fiscalPeriodId?: number,
    ): Promise<ARCustomerDetailResponseDto | null> {
    // Step 1: Resolve Fiscal Date Range Boundaries
    const dates = await this.resolveFiscalPeriodDates(fiscalPeriodId);
    const { startDate, endDate } = dates;

    // Step 2: Fetch Customer Profile from Sales DB
    const customerSql = `
        SELECT 
        client_id,
        client_name,
        client_address AS address,
        nif_no AS tax_number,
        COALESCE(credit_amount, 0) AS credit_limit,
        COALESCE(NULLIF(credit_period, ''), '30') AS credit_days,
        COALESCE(client_type, 'General') AS type
        FROM client_master
        WHERE client_id = ?
        LIMIT 1
    `;
    const customerRows = await this.salesDataSource.query(customerSql, [clientId]);
    if (!customerRows || customerRows.length === 0) {
        return null;
    }
    const custRow = customerRows[0];

    // Parse credit days cleanly using regex matching digits
    const creditDaysRaw = String(custRow.credit_days || '').trim();
    const match = creditDaysRaw.match(/\d+/);
    const creditDays = match ? parseInt(match[0], 10) : 30;

    // Initialize Debtor Response Payload
    const debtor: DebtorDetailDto = {
        id: String(custRow.client_id),
        name: custRow.client_name || 'Unknown',
        customer_code: String(custRow.client_id).padStart(6, '0'),
        address: custRow.address || 'Not available',
        phone: 'Not available',
        email: 'Not available',
        tax_number: custRow.tax_number || '',
        credit_limit: Number(custRow.credit_limit),
        credit_days: creditDays,
        type: custRow.type || 'General',
        currency: 'USD',
        outstanding: 0.0,
        debitTotal: 0.0,
        creditTotal: 0.0,
        advance_amount: 0.0,
        on_account_amount: 0.0,
        unallocated_amount: 0.0,
        total_adjusted_amount: 0.0,
        lastPaymentDate: null,
    };

    // Step 3: Fetch AR Aggregates & Balances from Accounts DB
    const debtorAccSql = `
        SELECT 
        total_debit, total_credit, outstanding_amount,
        advance_amount, on_account_amount, unallocated_amount,
        last_payment_date
        FROM ar_debtor_account
        WHERE client_id = ?
        LIMIT 1
    `;
    const debtorAccRows = await this.defaultDataSource.query(debtorAccSql, [clientId]);

    if (debtorAccRows && debtorAccRows.length > 0) {
        const dRow = debtorAccRows[0];
        debtor.advance_amount = Number(dRow.advance_amount || 0);
        debtor.on_account_amount = Number(dRow.on_account_amount || 0);
        debtor.unallocated_amount = Number(dRow.unallocated_amount || 0);
        debtor.lastPaymentDate = dRow.last_payment_date 
        ? new Date(dRow.last_payment_date).toISOString() 
        : null;

        // Check for Manual Adjustments (with a soft fallback error check block)
        try {
        const adjustmentSql = `
            SELECT COALESCE(SUM(adjusted_amount), 0) AS total_adjusted
            FROM ar_manual_adjustment 
            WHERE client_id = ?
        `;
        const adjRows = await this.defaultDataSource.query(adjustmentSql, [clientId]);
        debtor.total_adjusted_amount = Number(adjRows[0]?.total_adjusted || 0);
        } catch (e) {
        this.logger.warn(`ar_manual_adjustment table fallback used for client ${clientId}. Defaulting to 0.`);
        debtor.total_adjusted_amount = 0.0;
        }
    }

    // Step 4: Compute filtered context dynamic outstandings from ar_invoice_state
    let outstandingSql = `
        SELECT
        COALESCE(SUM(outstanding_amount), 0) AS total_outstanding,
        COALESCE(SUM(invoice_amount), 0)     AS total_debit,
        COALESCE(SUM(received_amount), 0)    AS total_credit
        FROM ar_invoice_state
        WHERE client_id = ?
    `;
    const outstandingParams: any[] = [clientId];

    if (startDate && endDate) {
        outstandingSql += ` AND invoice_date >= ? AND invoice_date <= ?`;
        outstandingParams.push(startDate, endDate);
    }
    const outRows = await this.defaultDataSource.query(outstandingSql, outstandingParams);
    if (outRows && outRows.length > 0) {
        debtor.outstanding = Number(outRows[0].total_outstanding || 0);
        debtor.debitTotal = Number(outRows[0].total_debit || 0);
        debtor.creditTotal = Number(outRows[0].total_credit || 0);
    }

    // Step 5: Extract Invoice tracking registers
    let invoiceSql = `
        SELECT
            ais.invoice_state_id,
            ais.source_invoice_id,
            ais.invoice_no,
            ais.invoice_date,
            ais.due_date,
            ais.invoice_amount AS final_amount,
            ais.received_amount,
            ais.outstanding_amount,
            ais.payment_status,
            COALESCE(je.is_posted, 0) AS is_posted,
            je.voucher_number
        FROM ar_invoice_state ais
        LEFT JOIN journal_entries je 
            ON ais.source_invoice_id = je.reference_id 
            AND je.reference_type = 'SALES_INVOICE' -- 🧠 Fixed: Changed 'Sales Invoice' to uppercase 'SALES_INVOICE'
        WHERE ais.client_id = ?
    `;
        const invoiceParams: any[] = [clientId];

        if (startDate && endDate) {
        invoiceSql += ` AND ais.invoice_date >= ? AND ais.invoice_date <= ?`;
        invoiceParams.push(startDate, endDate);
        }
        invoiceSql += ` ORDER BY ais.invoice_date DESC, ais.invoice_state_id DESC`;

        const invoiceRows = await this.defaultDataSource.query(invoiceSql, invoiceParams);
        const invoices: CustomerInvoiceItemDto[] = invoiceRows.map((inv: any) => {
        const finalAmount = Number(inv.final_amount || 0);
        const receivedAmount = Number(inv.received_amount || 0);
        const outstandingAmount = Number(inv.outstanding_amount || 0);

        // Business Logic payment evaluation mapping rules
        let paymentStatus = 'NOT RECEIVED';
        if (outstandingAmount <= 0.01) {
            paymentStatus = 'RECEIVED';
        } else if (receivedAmount > 0) {
            paymentStatus = 'PARTIALLY RECEIVED';
        }

        return {
            id: String(inv.invoice_state_id),
            invoice_state_id: Number(inv.invoice_state_id),
            sales_inv_no: inv.invoice_no || `INV-${inv.source_invoice_id}`,
            invoice_date: inv.invoice_date ? new Date(inv.invoice_date).toISOString() : null,
            due_date: inv.due_date ? new Date(inv.due_date).toISOString() : null,
            final_amount: finalAmount,
            received_amount: receivedAmount,
            outstanding_amount: outstandingAmount,
            payment_status: paymentStatus,
            currency: 'USD',
            
            // ── FIX: Safely parse to a Number or use loose comparison ──
            is_gl_posted: Number(inv.is_posted) === 1, // 🧠 Handles booleans, strings, or numbers safely
            voucher_number: inv.voucher_number || null,
        };
        });

        return { debtor, invoices };
    }
}