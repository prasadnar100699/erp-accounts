// alchem-accounts-api/src/modules/accounting/ap/services/purchase-invoice.service.ts
//
// Flat list of purchase invoices across ALL suppliers (replaces the
// Suppliers -> Supplier Detail drill-down).
//
// Source of truth: inventory.payment_waiting_list (same as getSuppliers /
// getSupplierDetail), joined with supplier_master and commercial_invoice
// (for accounting posting status).

import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CurrenciesService } from '../../currency/services/currencies.service';
import { BankConfigurationService } from '../../bank/services/bank-configuration.service';

export interface PurchaseInvoiceQuery {
  page?: string;
  limit?: string;
  companyKey?: string;
  supplierIds?: string; // csv of supplier_key
  waitingIds?: string; // csv of payment_waiting_id
  category?: string; // domestic | international
  postingStatus?: string; // POSTED | NOT_POSTED
  paymentStatus?: string; // csv, e.g. READY_FOR_PAYMENT,PAID
  fromDate?: string; // YYYY-MM-DD (payment request date)
  toDate?: string;
  search?: string; // invoice no or supplier name
  approvalStatus?: string; // payment_waiting_list.status
  queueStatus?: string; // alias for approvalStatus
  sentToBank?: string; // YES | NO
  canHold?: string; // 1 | 0
  sendForApproval?: string; // 1 | 0
  againstType?: string;
  currency?: string; // currency code
  departmentKey?: string;
  waitingCategory?: string;
  partyType?: string; // SUPPLIER | AGENT
  forwardingAgentKey?: string;
  pendingBy?: string;
  paymentDateFrom?: string;
  paymentDateTo?: string;
  currencyKey?: string; // internal resolved currency key
  includeAllStatuses?: string; // true for the complete waiting-list report
}

/** Treat NULL / '' / PENDING as "no voucher yet". */
const PAY_STATUS = `(CASE
  WHEN pw.payment_status IS NULL
    OR UPPER(TRIM(pw.payment_status)) IN ('', 'PENDING') THEN 'READY_FOR_PAYMENT'
  WHEN UPPER(TRIM(pw.payment_status)) = 'BANK_SLIP_GENERATED' THEN 'BANK_SLIP_CREATED'
  ELSE UPPER(TRIM(pw.payment_status)) END)`;

const POSTED = `(CASE WHEN COALESCE(ci.posted, 0) = 1 OR ci.je IS NOT NULL OR EXISTS (
  SELECT 1 FROM commercial_invoice ci_spi
   WHERE ci_spi.sup_prof_inv_key = spi.sup_prof_inv_key
     AND ci_spi.supplier_key = pw.supplier_key
     AND ci_spi.company_key = pw.company_key
     AND UPPER(REPLACE(TRIM(ci_spi.shipment_status), '_', '-')) = 'GRN-DONE'
     AND (COALESCE(ci_spi.accounting_posted + 0, 0) = 1 OR ci_spi.journal_entry_id IS NOT NULL)
) THEN 1 ELSE 0 END)`;
const AMOUNT = `COALESCE(pw.amount_need_to_pay, 0)`;

const FROM_SQL = `
  FROM payment_waiting_list pw
  LEFT JOIN supplier_master sm ON sm.supplier_key = pw.supplier_key
  LEFT JOIN supporting_accounts sa ON sa.supporting_accounts_key = pw.forwarding_agent_key
  LEFT JOIN (
    SELECT invoice_number, supplier_key, company_key,
           MAX(sup_prof_inv_key)                  AS sup_prof_inv_key,
           MAX(total_amount)                      AS ci_total_amount,
           MAX(COALESCE(accounting_posted + 0, 0)) AS posted,
           MAX(journal_entry_id)                   AS je
      FROM commercial_invoice
     GROUP BY invoice_number, supplier_key, company_key
  ) ci
    ON ci.invoice_number = pw.invoice_number
   AND ci.supplier_key = pw.supplier_key
   AND ci.company_key = pw.company_key
  LEFT JOIN sup_prof_inv spi
    ON spi.sup_prof_inv_key = COALESCE(
      ci.sup_prof_inv_key,
      (SELECT spi_match.sup_prof_inv_key
         FROM sup_prof_inv spi_match
        WHERE spi_match.company_key = pw.company_key
          AND spi_match.supplier_key = pw.supplier_key
          AND (TRIM(spi_match.custom_spfi_number) = TRIM(pw.invoice_number)
               OR TRIM(spi_match.sup_prof_inv_no) = TRIM(pw.invoice_number))
        ORDER BY spi_match.sup_prof_inv_key DESC
        LIMIT 1),
      (SELECT spi_match.sup_prof_inv_key
         FROM sup_prof_inv spi_match
        WHERE spi_match.sup_prof_inv_key = CASE
                WHEN TRIM(pw.invoice_number) REGEXP '^[0-9]+$'
                THEN CAST(TRIM(pw.invoice_number) AS UNSIGNED)
                ELSE NULL
              END
          AND spi_match.company_key = pw.company_key
          AND spi_match.supplier_key = pw.supplier_key
        LIMIT 1)
    )
   AND spi.company_key = pw.company_key
   AND spi.supplier_key = pw.supplier_key
`;

const INTERNATIONAL = `LOWER(COALESCE(sm.supplier_category, 'domestic')) IN ('international','foreign','import')`;

const toNumList = (csv?: string): number[] =>
  (csv ?? '')
    .split(',')
    .map((v) => Number(v.trim()))
    .filter((n) => Number.isFinite(n) && n > 0);

const toStrList = (csv?: string): string[] =>
  (csv ?? '')
    .split(',')
    .map((v) => v.trim().toUpperCase())
    .filter(Boolean);

@Injectable()
export class PurchaseInvoiceService {
  private readonly logger = new Logger(PurchaseInvoiceService.name);

  constructor(
    @InjectDataSource('inventory')
    private readonly inventoryDs: DataSource,
    @InjectDataSource('users')
    private readonly usersDs: DataSource,
    private readonly currenciesService: CurrenciesService,
    private readonly bankConfigurationService: BankConfigurationService,
  ) {}

  private buildWhere(q: PurchaseInvoiceQuery) {
    const where: string[] = [
      `(pw.supplier_key IS NOT NULL OR pw.forwarding_agent_key IS NOT NULL)`,
      `(pw.deleted = b'0' OR pw.deleted IS NULL)`,
      `(sm.supplier_key IS NULL OR sm.is_delete = 0 OR sm.is_delete IS NULL)`,
    ];
    const params: any[] = [];

    const companyKey = Number(q.companyKey);
    if (Number.isFinite(companyKey) && companyKey > 0) {
      where.push(`pw.company_key = ?`);
      params.push(companyKey);
    }

    const waitingIds = toNumList(q.waitingIds);
    if (waitingIds.length) {
      where.push(`pw.payment_waiting_id IN (${waitingIds.map(() => '?').join(',')})`);
      params.push(...waitingIds);
    }

    const supplierIds = toNumList(q.supplierIds);
    if (supplierIds.length) {
      where.push(`pw.supplier_key IN (${supplierIds.map(() => '?').join(',')})`);
      params.push(...supplierIds);
    }

    const cat = (q.category ?? '').toLowerCase();
    if (cat === 'international') where.push(`pw.supplier_key IS NOT NULL AND ${INTERNATIONAL}`);
    else if (cat === 'domestic') where.push(`pw.supplier_key IS NOT NULL AND NOT (${INTERNATIONAL})`);

    const partyType = (q.partyType ?? '').trim().toUpperCase();
    if (partyType === 'SUPPLIER') where.push(`pw.supplier_key IS NOT NULL`);
    else if (partyType === 'AGENT') where.push(`pw.forwarding_agent_key IS NOT NULL`);

    const posting = (q.postingStatus ?? '').toUpperCase();
    if (posting === 'POSTED') where.push(`${POSTED} = 1`);
    else if (posting === 'NOT_POSTED') where.push(`${POSTED} = 0`);

    const payStatuses = toStrList(q.paymentStatus);
    if (payStatuses.length) {
      where.push(`${PAY_STATUS} IN (${payStatuses.map(() => '?').join(',')})`);
      params.push(...payStatuses);
    }

    if (q.fromDate) {
      where.push(`DATE(pw.updated_at) >= DATE(?)`);
      params.push(q.fromDate);
    }

    if (q.toDate) {
      where.push(`DATE(pw.updated_at) <= DATE(?)`);
      params.push(q.toDate);
    }

    const approvalStatus = (q.approvalStatus ?? q.queueStatus ?? '').trim().toUpperCase();
    if (approvalStatus) {
      where.push(`UPPER(TRIM(COALESCE(pw.status, ''))) = ?`);
      params.push(approvalStatus);
    } else if (String(q.includeAllStatuses).toLowerCase() !== 'true') {
      // Preserve the existing Purchase Invoices screen's approved-only default.
      where.push(`UPPER(TRIM(COALESCE(pw.status, ''))) = 'APPROVED'`);
    }

    const sentToBank = (q.sentToBank ?? '').trim().toUpperCase();
    if (sentToBank === 'YES') {
      where.push(`UPPER(TRIM(COALESCE(pw.sent_to_bank, ''))) IN ('YES','Y','1','TRUE','SENT')`);
    } else if (sentToBank === 'NO') {
      where.push(`UPPER(TRIM(COALESCE(pw.sent_to_bank, ''))) IN ('','NO','N','0','FALSE')`);
    }

    if (q.canHold === '1' || q.canHold === '0') {
      where.push(`COALESCE(pw.can_hold + 0, 0) = ?`);
      params.push(Number(q.canHold));
    }
    if (q.sendForApproval === '1' || q.sendForApproval === '0') {
      where.push(`COALESCE(pw.send_for_approval + 0, 0) = ?`);
      params.push(Number(q.sendForApproval));
    }

    const againstType = (q.againstType ?? '').trim().toUpperCase();
    if (againstType) {
      where.push(`UPPER(TRIM(COALESCE(pw.against_type, ''))) = ?`);
      params.push(againstType);
    }

    const currencyKey = Number(q.currencyKey);
    if (Number.isFinite(currencyKey) && currencyKey > 0) {
      where.push(`COALESCE(pw.currency_key, sa.currency_key, sm.supplier_currency) = ?`);
      params.push(currencyKey);
    }

    const departmentKey = Number(q.departmentKey);
    if (Number.isFinite(departmentKey) && departmentKey > 0) {
      where.push(`pw.department_key = ?`);
      params.push(departmentKey);
    }

    const waitingCategory = (q.waitingCategory ?? '').trim().toUpperCase();
    if (waitingCategory) {
      where.push(`UPPER(TRIM(COALESCE(pw.category, ''))) = ?`);
      params.push(waitingCategory);
    }

    const forwardingAgentKey = Number(q.forwardingAgentKey);
    if (Number.isFinite(forwardingAgentKey) && forwardingAgentKey > 0) {
      where.push(`pw.forwarding_agent_key = ?`);
      params.push(forwardingAgentKey);
    }

    const pendingBy = (q.pendingBy ?? '').trim();
    if (pendingBy) {
      where.push(`pw.pending_by LIKE ?`);
      params.push(`%${pendingBy}%`);
    }

    if (q.paymentDateFrom) {
      where.push(`DATE(pw.payment_date) >= DATE(?)`);
      params.push(q.paymentDateFrom);
    }
    if (q.paymentDateTo) {
      where.push(`DATE(pw.payment_date) <= DATE(?)`);
      params.push(q.paymentDateTo);
    }

    const search = (q.search ?? '').trim();
    if (search) {
      where.push(`(
        pw.invoice_number LIKE ?
        OR spi.sup_prof_inv_no LIKE ?
        OR sm.supplier_name LIKE ?
        OR sa.name LIKE ?
        OR pw.bank_reference_no LIKE ?
        OR pw.swift_copy_id LIKE ?
      )`);
      params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
    }

    return { whereSql: `WHERE ${where.join(' AND ')}`, params };
  }

  private async currencyMap(): Promise<Record<string, string>> {
    const map: Record<string, string> = {};
    const currencies = await this.currenciesService.getCurrencies();
    for (const c of currencies) map[String(c.currency_key)] = c.currency_code;
    return map;
  }

  private async getCompanyLocalCurrency(companyKey: number): Promise<string | null> {
    if (!companyKey) return null;
    const rows = await this.usersDs.query(
      `SELECT COALESCE(NULLIF(UPPER(TRIM(cm.currency_code)), ''), UPPER(TRIM(CAST(c.default_currency AS CHAR)))) AS local_currency
         FROM company_master c
         LEFT JOIN currency_master cm
           ON cm.currency_key = CAST(c.default_currency AS UNSIGNED)
          AND (cm.delete_flag IS NULL OR CAST(cm.delete_flag AS UNSIGNED) = 0)
        WHERE c.company_key = ?
        LIMIT 1`,
      [companyKey],
    );
    const value = rows?.[0]?.local_currency;
    return value ? String(value).trim().toUpperCase() : null;
  }

  private async getExactPurchaseFxRate(
    companyKey: number,
    currencyKey: number | null,
    rateDate: Date | string | null,
    currencyCode: string,
    localCurrency: string | null,
  ): Promise<number | null> {
    const currency = String(currencyCode || '').trim().toUpperCase();
    if (!currency || !localCurrency) return null;
    if (currency === localCurrency) return 1;
    if (!currencyKey || !rateDate) return null;
    // Raw MySQL DATETIME values may arrive as JavaScript Date objects.
    // String(date).slice(0, 10) produces values like "Tue Dec 29", which
    // cannot match forex_rate_date. Preserve the database calendar date.
    const date =
      rateDate instanceof Date
        ? `${rateDate.getFullYear()}-${String(rateDate.getMonth() + 1).padStart(2, '0')}-${String(rateDate.getDate()).padStart(2, '0')}`
        : String(rateDate).trim().slice(0, 10);

    const rows = await this.inventoryDs.query(
      `SELECT f.forex_rate_avg AS exchange_rate
         FROM forex_rate_master f
        WHERE f.company_key = ?
          AND f.currency_key = ?
          AND DATE(f.forex_rate_date) = DATE(?)
          AND IFNULL(f.active_status, 1) = 1
          AND IFNULL(f.is_delete, 0) = 0
          AND f.forex_rate_avg IS NOT NULL
          AND f.forex_rate_avg > 0
        ORDER BY f.forex_rate_key DESC
        LIMIT 1`,
      [companyKey, currencyKey, date],
    );
    const rate = rows?.[0]?.exchange_rate;
    return rate == null || Number(rate) <= 0 ? null : Number(rate);
  }

  async list(q: PurchaseInvoiceQuery) {
    const page = Math.max(1, Number(q.page) || 1);
    const limit = Math.min(5000, Math.max(1, Number(q.limit) || 20));
    const offset = (page - 1) * limit;
    const ccyMap = await this.currencyMap();
    const requestedCurrency = (q.currency ?? '').trim().toUpperCase();
    const currencyKey = requestedCurrency
      ? Object.entries(ccyMap).find(([, code]) => String(code).toUpperCase() === requestedCurrency)?.[0]
      : undefined;
    const { whereSql, params } = this.buildWhere({ ...q, currencyKey });

    const [rows, summaryRows] = await Promise.all([
      this.inventoryDs.query(
        `
        SELECT
          pw.payment_waiting_id,
          pw.invoice_number,
          pw.invoice_date,
          pw.supplier_key,
          pw.against_type,
          pw.amount_need_to_pay,
          pw.bank_key,
          pw.can_hold,
          pw.category,
          pw.company_key,
          pw.created_at,
          pw.credit_amount,
          COALESCE(pw.currency_key, sa.currency_key, sm.supplier_currency) AS currency_key,
          pw.department_key,
          pw.forwarding_agent_key,
          pw.license_number,
          pw.merged,
          pw.merged_parent_id,
          pw.order_for,
          pw.payment_terms,
          pw.pending_by,
          pw.reason,
          pw.send_for_approval,
          pw.status                  AS queue_status,
          pw.sent_to_bank,
          pw.email_heading,
          pw.payment_date,
          pw.sent_to_bank_date,
          pw.bank_reference_no,
          pw.swift_copy_id,
          pw.swift_copy_updated_date,
          pw.tax_amount,
          pw.total_amount,
          pw.partial_paid_amount,
          pw.updated_at,
          pw.user_id,
          pw.field,
          ${PAY_STATUS}              AS payment_status,
          pw.remark,
          COALESCE(NULLIF(TRIM(spi.custom_spfi_number), ''),
                   NULLIF(TRIM(spi.sup_prof_inv_no), '')) AS proforma_invoice_number,
          ci.ci_total_amount           AS commercial_invoice_amount,
          sm.supplier_name,
          sm.supplier_category,
          sa.name AS agent_name,
          sa.supporting_account_type AS agent_type,
          sm.supplier_currency,
          ${POSTED}                  AS posted,
          COALESCE(ci.je, (SELECT MAX(ci_spi.journal_entry_id)
             FROM commercial_invoice ci_spi
            WHERE ci_spi.sup_prof_inv_key = spi.sup_prof_inv_key
              AND ci_spi.company_key = pw.company_key
              AND UPPER(REPLACE(TRIM(ci_spi.shipment_status), '_', '-')) = 'GRN-DONE')) AS journal_entry_id
        ${FROM_SQL}
        ${whereSql}
        ORDER BY pw.updated_at DESC, pw.payment_waiting_id DESC
        LIMIT ${limit} OFFSET ${offset}
        `,
        params,
      ),
      this.inventoryDs.query(
        `
        SELECT
          COALESCE(pw.currency_key, sa.currency_key, sm.supplier_currency)                     AS currency_key,
          COUNT(*)                                                          AS total_count,
          COALESCE(SUM(COALESCE(pw.total_amount, 0)), 0)                    AS total_amount,
          COALESCE(SUM(${AMOUNT}), 0)                                       AS requested_amount,
          COALESCE(SUM(COALESCE(pw.partial_paid_amount, 0)), 0)             AS paid_amount,
          COALESCE(SUM(${AMOUNT}), 0)                                       AS unpaid_amount,
          COALESCE(SUM(CASE WHEN ${POSTED} = 0 THEN 1 ELSE 0 END), 0)       AS not_posted_count,
          COALESCE(SUM(CASE WHEN ${POSTED} = 0 THEN ${AMOUNT} ELSE 0 END), 0) AS not_posted_amount,
          COALESCE(SUM(CASE WHEN ${PAY_STATUS} = 'READY_FOR_PAYMENT' THEN 1 ELSE 0 END), 0) AS unpaid_count,
          COALESCE(SUM(CASE WHEN ${PAY_STATUS} = 'PAID' THEN 1 ELSE 0 END), 0) AS paid_count
        ${FROM_SQL}
        ${whereSql}
        GROUP BY COALESCE(pw.currency_key, sa.currency_key, sm.supplier_currency)
        `,
        params,
      ),
    ]);

    // payment_waiting_list.bank_key stores bank_details.bank_details_key.
    // Resolve the selected company account first, then use its linked bank_key
    // (bank_master key) only for ledger/slip configuration and bank-name lookup.
    const bankDetailKeys = Array.from(
      new Set(
        rows
          .map((r: any) => (r.bank_key != null ? Number(r.bank_key) : null))
          .filter((key: number | null): key is number => key != null && key > 0),
      ),
    );
    const bankDetails = new Map<number, any>();
    if (bankDetailKeys.length) {
      const detailRows: any[] = await this.inventoryDs.query(
        `SELECT bank_details_key, bank_key, bank_branch_name, account_number,
                account_holder_name, bank_currency
           FROM bank_details
          WHERE bank_details_key IN (${bankDetailKeys.map(() => '?').join(',')})
            AND (active_status = 1 OR active_status IS NULL)`,
        bankDetailKeys,
      );
      for (const detail of detailRows) {
        bankDetails.set(Number(detail.bank_details_key), detail);
      }
    }

    const bankMasterKeys = Array.from(
      new Set(
        Array.from(bankDetails.values())
          .map((detail: any) => Number(detail.bank_key))
          .filter((key: number) => Number.isFinite(key) && key > 0),
      ),
    );
    const bankCfg = new Map<number, any>();
    await Promise.all(
      bankMasterKeys.map(async (key) => {
        try {
          bankCfg.set(key, await this.bankConfigurationService.getBankConfiguration(key));
        } catch (e: any) {
          this.logger.warn(`Bank config failed for bank_master key ${key}: ${e?.message}`);
        }
      }),
    );

    const data = await Promise.all(rows.map(async (r: any) => {
      // Keep the original payment_waiting_list value as bankKey for existing
      // payment payload compatibility; use bankDetails.bank_key for config.
      const bankKey = r.bank_key != null ? Number(r.bank_key) : null;
      const bankDetail = bankKey ? bankDetails.get(bankKey) : null;
      const bankMasterKey = bankDetail?.bank_key != null ? Number(bankDetail.bank_key) : null;
      const cfg = bankMasterKey ? bankCfg.get(bankMasterKey) : null;
      const cat = String(r.supplier_category ?? '').toLowerCase();
      const isAgent = String(r.against_type ?? '').trim().toUpperCase() === 'AGENT_INVOICE' || (r.forwarding_agent_key != null && r.supplier_key == null);
      const partyName = isAgent ? (r.agent_name ?? `Agent #${r.forwarding_agent_key}`) : (r.supplier_name ?? '—');
      const companyKey = r.company_key != null ? Number(r.company_key) : 0;
      const invoiceCreationDate = r.created_at ?? null;
      let localCurrency: string | null = null;
      let invoiceFxRate: number | null = null;
      if (!isAgent && companyKey > 0) {
        try { localCurrency = await this.getCompanyLocalCurrency(companyKey); } catch (error: any) {
          this.logger.warn(`Could not resolve local currency for company ${companyKey}: ${error?.message}`);
        }
        invoiceFxRate = await this.getExactPurchaseFxRate(
          companyKey,
          r.currency_key != null ? Number(r.currency_key) : null,
          invoiceCreationDate,
          ccyMap[String(r.currency_key)] || '',
          localCurrency,
        );
      }
      const invoiceCurrency = String(ccyMap[String(r.currency_key)] || '').toUpperCase();
      const fxRateMissing = !isAgent && !!invoiceCurrency &&
        invoiceCurrency !== localCurrency && invoiceFxRate == null;
      const totalCiSpiAmount = Number(r.total_amount ?? 0);
      return {
        id: Number(r.payment_waiting_id),
        partyType: isAgent ? 'AGENT' : 'SUPPLIER',
        partyName,
        paymentWaitingId: Number(r.payment_waiting_id),
        invoiceNumber: r.invoice_number,
        invoiceDate: r.invoice_date,
        againstType: r.against_type ?? null,
        amountNeedToPay: Number(r.amount_need_to_pay ?? 0),
        canHold: Number(r.can_hold ?? 0) === 1,
        category: r.category ?? null,
        companyKey: r.company_key != null ? Number(r.company_key) : null,
        createdAt: r.created_at ?? null,
        invoiceCreationDate,
        creditAmount: Number(r.credit_amount ?? 0),
        currencyKey: r.currency_key != null ? Number(r.currency_key) : null,
        departmentKey: r.department_key != null ? Number(r.department_key) : null,
        forwardingAgentKey: r.forwarding_agent_key != null
          ? Number(r.forwarding_agent_key)
          : null,
        licenseNumber: r.license_number ?? null,
        merged: Number(r.merged ?? 0) === 1,
        mergedParentId: r.merged_parent_id != null ? Number(r.merged_parent_id) : null,
        orderFor: r.order_for ?? null,
        paymentTerms: r.payment_terms ?? null,
        pendingBy: r.pending_by ?? null,
        reason: r.reason ?? null,
        sendForApproval: Number(r.send_for_approval ?? 0) === 1,
        status: r.queue_status ?? null,
        sentToBank: r.sent_to_bank ?? null,
        emailHeading: r.email_heading ?? null,
        paymentDate: r.payment_date ?? null,
        sentToBankDate: r.sent_to_bank_date ?? null,
        bankReferenceNo: r.bank_reference_no ?? null,
        swiftCopyId: r.swift_copy_id ?? null,
        swiftCopyUpdatedDate: r.swift_copy_updated_date ?? null,
        taxAmount: Number(r.tax_amount ?? 0),
        updatedAt: r.updated_at ?? null,
        userId: r.user_id != null ? Number(r.user_id) : null,
        field: r.field ?? null,
        supplierId: r.supplier_key != null ? Number(r.supplier_key) : null,
        supplierName: partyName,
        agentName: r.agent_name ?? null,
        supplierCategory: isAgent ? 'AGENT' : (['international', 'foreign', 'import'].includes(cat) ? 'INTERNATIONAL' : 'DOMESTIC'),
        currency: ccyMap[String(r.currency_key)] || 'N/A',
        totalAmount: totalCiSpiAmount,
        proformaInvoiceNumber: r.proforma_invoice_number ?? null,
        commercialInvoiceAmount: totalCiSpiAmount,
        localCurrency,
        invoiceFxRate,
        fxRateMissing,
        fxConvertedAmount: invoiceFxRate == null ? null : totalCiSpiAmount * invoiceFxRate,
        currentRequestAmount: Number(r.amount_need_to_pay ?? 0),
        paidAmount: Number(r.partial_paid_amount ?? 0),
        partialPaidAmount: Number(r.partial_paid_amount ?? 0),
        payableAmount: Number(r.amount_need_to_pay ?? 0),
        approvalStatus: String(r.queue_status ?? '').toUpperCase(),
        paymentStatus: r.payment_status,
        postingStatus: Number(r.posted) === 1 ? 'POSTED' : 'NOT_POSTED',
        journalEntryId: r.journal_entry_id != null ? Number(r.journal_entry_id) : null,
        remark: r.remark ?? null,
        bankKey,
        bankName: cfg?.bankName ?? null,
        bankDetailsKey: bankDetail?.bank_details_key != null ? Number(bankDetail.bank_details_key) : null,
        bankBranchName: bankDetail?.bank_branch_name ?? null,
        bankAccountNumber: bankDetail?.account_number ?? null,
        ledgerAccountId: cfg?.ledgerAccountId ?? null,
        ledgerName: cfg?.ledgerName ?? null,
        ledgerCode: cfg?.ledgerCode ?? null,
        bankMappingExists: cfg?.hasLedgerMapping ?? false,
        slipTemplateExists: cfg?.hasSlipTemplate ?? false,
      };
    }));

    // Amounts are never added across currencies: one entry per currency.
    const sum = {
      totalCount: 0, notPostedCount: 0, unpaidCount: 0, paidCount: 0,
    };
    const byCurrency = summaryRows.map((s: any) => {
      sum.totalCount += Number(s.total_count ?? 0);
      sum.notPostedCount += Number(s.not_posted_count ?? 0);
      sum.unpaidCount += Number(s.unpaid_count ?? 0);
      sum.paidCount += Number(s.paid_count ?? 0);
      return {
        currency: ccyMap[String(s.currency_key)] || 'N/A',
        totalAmount: Number(s.total_amount ?? 0),
        requestedAmount: Number(s.requested_amount ?? 0),
        notPostedAmount: Number(s.not_posted_amount ?? 0),
        unpaidAmount: Number(s.unpaid_amount ?? 0),
        paidAmount: Number(s.paid_amount ?? 0),
      };
    });
    const total = sum.totalCount;

    return {
      data,
      pagination: { page, limit, total },
      summary: { ...sum, byCurrency },
    };
  }

  /** Supplier dropdown options (suppliers that have at least one invoice). */
  async filters(companyKey?: string, includeAllStatuses?: string) {
    const params: any[] = [];
    let companySql = '';
    const ck = Number(companyKey);
    if (Number.isFinite(ck) && ck > 0) {
      companySql = ` AND pw.company_key = ?`;
      params.push(ck);
    }
    const statusSql = String(includeAllStatuses).toLowerCase() === 'true'
      ? ''
      : ` AND UPPER(TRIM(COALESCE(pw.status, ''))) = 'APPROVED'`;
    const [rows, departments, categories, againstTypes, currencies] = await Promise.all([
      this.inventoryDs.query(
        `
        SELECT sm.supplier_key AS id, sm.supplier_name AS name, COUNT(*) AS cnt
          FROM payment_waiting_list pw
          INNER JOIN supplier_master sm ON sm.supplier_key = pw.supplier_key
         WHERE pw.supplier_key IS NOT NULL
           AND (pw.deleted = b'0' OR pw.deleted IS NULL)
           AND (sm.is_delete = 0 OR sm.is_delete IS NULL)
           ${statusSql}
           ${companySql}
         GROUP BY sm.supplier_key, sm.supplier_name
         ORDER BY sm.supplier_name ASC
        `,
        params,
      ),
      this.inventoryDs.query(
        `SELECT DISTINCT department_key AS id FROM payment_waiting_list pw
          WHERE (pw.deleted = b'0' OR pw.deleted IS NULL) AND department_key IS NOT NULL ${companySql}
          ORDER BY department_key`,
        params,
      ),
      this.inventoryDs.query(
        `SELECT DISTINCT category AS value FROM payment_waiting_list pw
          WHERE (pw.deleted = b'0' OR pw.deleted IS NULL) AND category IS NOT NULL AND TRIM(category) <> '' ${companySql}
          ORDER BY category`,
        params,
      ),
      this.inventoryDs.query(
        `SELECT DISTINCT against_type AS value FROM payment_waiting_list pw
          WHERE (pw.deleted = b'0' OR pw.deleted IS NULL) AND against_type IS NOT NULL AND TRIM(against_type) <> '' ${companySql}
          ORDER BY against_type`,
        params,
      ),
      this.currenciesService.getCurrencies(),
    ]);
    return {
      suppliers: rows.map((r: any) => ({
        id: Number(r.id),
        name: r.name,
        count: Number(r.cnt),
      })),
      departments: departments.map((r: any) => ({ id: Number(r.id), name: `Department #${r.id}` })),
      categories: categories.map((r: any) => String(r.value)),
      againstTypes: againstTypes.map((r: any) => String(r.value)),
      currencies: currencies.map((c: any) => ({ code: c.currency_code, name: c.currency_name })),
    };
  }
}
