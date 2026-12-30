// src/modules/accounting/cashier/services/cash-receive-voucher-print.service.ts
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  StreamableFile,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import * as fs from 'fs';
import * as path from 'path';
import PDFDocument from 'pdfkit';

import { CashTransactionRepository } from '../repositories/cash-transaction.repository';
import { fetchUserNames } from '../../../../common/utils/user-key.util';

// ── Company letterhead (override via env if needed) ──────────────────────
const COMPANY = {
  name: 'ALCHEM INDUSTRIES',
  address:
    process.env.COMPANY_ADDRESS ||
    '13, Rue de la Victoire - B.P. 2491 Bujumbura, Burundi - Tel: 22 22 26 32 / 22 24 98 84 - Mob: 75 991 785 - Fax: 22 22 29 55 - RC: ____ - NIF: 4000008291',
  activities: [
    'Produits pharmaceutiques à usage humain',
    'Produits pharmaceutiques à usage vétérinaire',
    'Équipements médicaux et diagnostiques',
    'Produits pour l\u2019agriculture',
    'Produits chimiques et produits de piscine',
  ],
  contacts: ['info@alchemburundi.com', 'www.alchemburundi.com'],
  logoPath:
    process.env.COMPANY_LOGO_PATH ||
    path.resolve(process.cwd(), 'storage', 'app-logo', 'alchem_logo_final.png'),
};

function amountToInternationalWords(amount: number): string {
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const underThousand = (n: number): string => {
    const parts: string[] = [];
    if (n >= 100) { parts.push(`${ones[Math.floor(n / 100)]} Hundred`); n %= 100; }
    if (n >= 20) { parts.push(tens[Math.floor(n / 10)]); n %= 10; }
    if (n > 0) parts.push(ones[n]);
    return parts.join(' ');
  };
  const toWords = (n: number): string => {
    if (n >= 1_000_000_000) {
      return [`${toWords(Math.floor(n / 1_000_000_000))} Billion`, toWords(n % 1_000_000_000)].filter(Boolean).join(' ');
    }
    return [
      n >= 1_000_000 ? `${underThousand(Math.floor(n / 1_000_000))} Million` : '',
      n % 1_000_000 >= 1_000 ? `${underThousand(Math.floor((n % 1_000_000) / 1_000))} Thousand` : '',
      underThousand(n % 1_000),
    ].filter(Boolean).join(' ');
  };
  const totalCents = Math.round(Math.abs(amount) * 100);
  const cents = totalCents % 100;
  const words = toWords(Math.floor(totalCents / 100)) || 'Zero';
  return `${words}${cents ? ` and ${String(cents).padStart(2, '0')}/100` : ''} Only`;
}

interface ReceiveVoucherData {
  voucherNo: string;
  dateText: string;
  ledgerName: string;
  invoiceNo: string;
  currency: string;
  amountText: string;
  amountWords: string;
  receivedFrom: string;
  narration: string;
  receivedBy: string;
  createdBy: string;
  title: string;
  paymentMode: string;
  paymentReference: string;
  instrumentDate: string;
  bankName: string;
  pendingClearance: boolean;
}

interface ReceiveVoucherContext {
  ledgerName: string;
  invoiceNo: string;
  payerName: string;
  createdByKey: number | null;
  createdByName: string | null;
}

@Injectable()
export class CashReceiveVoucherPrintService {
  private readonly logger = new Logger(CashReceiveVoucherPrintService.name);

  constructor(
    private readonly cashTxRepo: CashTransactionRepository,
    @InjectDataSource() private readonly accountsDs: DataSource,
    @InjectDataSource('sales') private readonly salesDs: DataSource,
    @InjectDataSource('users') private readonly usersDs: DataSource,
  ) {}

  async generate(cashTransactionId: number, payerOverride?: string): Promise<StreamableFile> {
    const row: any = await this.cashTxRepo.findById(cashTransactionId);
    if (!row) throw new NotFoundException('Cash transaction not found.');
    if (row.direction !== 'IN') {
      throw new BadRequestException('Payment Receipt is only available for cash receives.');
    }

    const ctx = await this.loadContext(row.source_type, Number(row.source_id), row.source_ref);

    // Resolve all user names in one lookup
    const keys = [row.paid_by, ctx.createdByKey].filter(
      (k): k is number => k != null,
    );
    const names = await fetchUserNames(this.usersDs, keys);
    const nameOf = (k: number | null | undefined) =>
      k != null ? (names.get(Number(k)) ?? `User #${k}`) : '';

    const amount = Number(row.local_amount ?? row.amount ?? 0);
    const currency = String(row.local_currency || row.currency_code || 'BIF').toUpperCase();
    const narration = String(row.narration || '').trim();

    // Customer receipts: source_ref is the receipt number, not an invoice number
    const isCustomerReceipt = row.source_type === 'AR_RECEIPT';
    const isCashMode = String(row.payment_mode_name || '').trim().toUpperCase() === 'CASH';

    const data: ReceiveVoucherData = {
      voucherNo: row.voucher_number || (isCustomerReceipt && row.source_ref) || `CR-${row.id}`,
      title: isCustomerReceipt ? 'CASH RECEIVED' : 'CASH PAYMENT',
      dateText: this.fmtDateTime(row.payment_date),
      ledgerName: isCustomerReceipt && !isCashMode ? '—' : ctx.ledgerName,
      invoiceNo: ctx.invoiceNo || (isCustomerReceipt ? '' : row.source_ref || ''),
      currency,
      amountText: amount.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }),
      amountWords: amountToInternationalWords(amount),
      receivedFrom: payerOverride?.trim() || row.receiver_name?.trim() || ctx.payerName || '—',
      narration: narration || `Being cash received towards ${ctx.ledgerName}`,
      receivedBy: nameOf(row.paid_by),
      // The cashier who processed/created the cash transaction is the preparer.
      // paid_by resolves to the cashier user for cashier receipt entries.
      createdBy: nameOf(row.paid_by) || ctx.createdByName || nameOf(ctx.createdByKey),
      paymentMode: String(row.payment_mode_name || '—'),
      paymentReference: String(
        row.cheque_no || row.cheque_number || row.reference_no || row.transaction_id || '—',
      ),
      instrumentDate: row.instrument_date ? this.fmtDateOnly(row.instrument_date) : '—',
      bankName: (narration.match(/(?:^|\|\s*)Bank:\s*([^|]+)/i)?.[1] || '—').trim(),
      pendingClearance: String(row.clearance_status || '').toUpperCase() === 'PENDING',
    };

    const pdf = await this.render(data);
    return new StreamableFile(pdf, {
      type: 'application/pdf',
      disposition: `inline; filename="Payment_Receipt_${data.voucherNo}.pdf"`,
    });
  }

  private fmtDateOnly(value: Date | string): string {
    const d = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(d.getTime())) return String(value ?? '');
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Bujumbura', day: '2-digit', month: '2-digit', year: 'numeric',
    }).format(d);
  }

  private fmtDateTime(v: Date | string): string {
    const d = v instanceof Date ? v : new Date(v);
    if (Number.isNaN(d.getTime())) return String(v ?? '');
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Bujumbura',
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).format(d).replace(',', '');
  }

  // ─────────────────────────────────────────────────────────────
  // Source-specific lookups (one DB per query)
  // ─────────────────────────────────────────────────────────────
  private async loadContext(
    sourceType: string,
    sourceId: number,
    sourceRef: string | null,
  ): Promise<ReceiveVoucherContext> {
    const fallback: ReceiveVoucherContext = {
      ledgerName: 'Cash In Hand',
      invoiceNo: '',
      payerName: '',
      createdByKey: null,
      createdByName: null,
    };

    const toKey = (v: any) =>
      v != null && Number.isSafeInteger(Number(v)) && Number(v) > 0 ? Number(v) : null;

    try {
      const normalized = String(sourceType || '').toUpperCase().trim();
      if (normalized === 'AR_RECEIPT') {
        const rows = await this.accountsDs.query(
          `SELECT
             r.created_by,
             r.created_by_id,
             r.remarks,
             COALESCE(
               GROUP_CONCAT(DISTINCT s.invoice_no ORDER BY s.invoice_no SEPARATOR ', '),
               ''
             ) AS invoice_nos
           FROM ar_receipts r
           LEFT JOIN ar_receipt_allocation a
             ON a.receipt_id = r.receipt_id
           LEFT JOIN ar_invoice_state s
             ON s.invoice_state_id = a.invoice_state_id
           WHERE r.receipt_id = ?
           GROUP BY r.receipt_id, r.created_by, r.created_by_id, r.remarks
           LIMIT 1`,
          [sourceId],
        );
        const receipt = rows?.[0];
        if (receipt) {
          return {
            ledgerName: 'Cash In Hand',
            // Credit-client receipts can be allocated to one or multiple invoices.
            // Resolve invoice numbers through ar_receipt_allocation -> ar_invoice_state.
            invoiceNo: String(receipt.invoice_nos ?? '').trim(),
            payerName: '',
            createdByKey: toKey(receipt.created_by_id),
            createdByName: String(receipt.created_by ?? '').trim() || null,
          };
        }
      }

      if (['CASH_SALES_INVOICE', 'SALES_INVOICE', 'SI', 'CASH_SALES_RECEIVE'].includes(normalized)) {
        const rows = await this.salesDs.query(
          `
          SELECT sh.sales_inv_no, sh.user_id, sh.approval_status, sh.pending_by, cm.client_name
          FROM sales_head sh
          LEFT JOIN client_master cm ON cm.client_id = sh.client_id
          WHERE sh.sales_inv_id = ?
          LIMIT 1
          `,
          [sourceId],
        );

        const x = rows?.[0];
        if (x) {
          return {
            ledgerName: 'Cash In Hand',
            invoiceNo: x.sales_inv_no || sourceRef || '',
            payerName: x.client_name || '',
            createdByKey: toKey(x.user_id),
            createdByName: null,
          };
        }
      }
    } catch (e) {
      this.logger.error(
        `Receive voucher context lookup failed (${sourceType}-${sourceId}): ${(e as Error).message}`,
      );
    }

    return fallback;
  }

  // ─────────────────────────────────────────────────────────────
  // PDF: A4 portrait, voucher occupies the top half only
  // ─────────────────────────────────────────────────────────────
  private render(d: ReceiveVoucherData): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        layout: 'portrait',
        margin: 0,
        info: { Title: `Payment_Receipt_${d.voucherNo}` },
      });
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(Buffer.from(c)));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const left = 28;
      const right = 567;
      const width = right - left;
      const navy = '#173B63';
      const ink = '#101828';
      const muted = '#667085';
      const line = '#D0D5DD';
      const tint = '#F2F5F9';

      type Opts = PDFKit.Mixins.TextOptions & { size?: number; color?: string; bold?: boolean };
      const text = (value: string, x: number, y: number, o: Opts = {}) => {
        const { size = 8, color = ink, bold = false, ...rest } = o;
        doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size).fillColor(color)
          .text(value || '—', x, y, rest);
      };
      const rule = (x1: number, y: number, x2: number, color = line, w = 0.6) =>
        doc.moveTo(x1, y).lineTo(x2, y).lineWidth(w).strokeColor(color).stroke();

      // Header
      doc.rect(left, 18, width, 4).fill(navy);
      if (fs.existsSync(COMPANY.logoPath)) {
        doc.image(COMPANY.logoPath, left, 30, { fit: [160, 42] });
      } else {
        text(COMPANY.name, left, 42, { size: 16, bold: true, color: navy });
      }
      const headX = right - 260;
      text(d.title, headX, 30, { size: 15, bold: true, color: navy, width: 260, align: 'right' });
      text(`No. ${d.voucherNo}`, headX, 50, { size: 10, bold: true, width: 260, align: 'right' });
      text(`Date: ${d.dateText}`, headX, 64, { size: 8, color: muted, width: 260, align: 'right' });
      text(COMPANY.activities.join('  •  '), left, 76, { size: 5.7, color: muted, width, height: 16, align: 'center' });
      rule(left, 92, right, navy, 1);

      // Details grid: 3 rows x 3 columns
      const col = width / 3;
      const cell = (label: string, value: string, c: number, r: number, span = 1) => {
        const x = left + c * col;
        const y = 100 + r * 30;
        doc.rect(x, y, col * span, 30).lineWidth(0.6).strokeColor(line).stroke();
        text(label, x + 7, y + 5, { size: 6.5, color: muted });
        text(value, x + 7, y + 16, { size: 9, bold: true, width: col * span - 14, height: 11, ellipsis: true });
      };
      cell('Received from', d.receivedFrom, 0, 0, 2);
      cell('Invoice reference', d.invoiceNo, 2, 0);
      cell('Payment mode', d.paymentMode, 0, 1);
      cell('Transaction / cheque reference', d.paymentReference, 1, 1);
      cell('Cheque / instrument date', d.instrumentDate, 2, 1);
      cell('Bank name', d.bankName, 0, 2);
      cell('Received into ledger', d.ledgerName, 1, 2);
      cell('Payment date', d.dateText, 2, 2);

      // Amount: words on the left, figures on the right
      const boxW = 190;
      const boxX = right - boxW;
      doc.rect(left, 198, width - boxW, 48).fill(tint);
      doc.rect(boxX, 198, boxW, 48).fill(navy);
      text('Amount in words', left + 8, 204, { size: 6.5, color: muted });
      text(`${d.currency} ${d.amountWords}`, left + 8, 216, {
        size: 9, bold: true, width: width - boxW - 16, height: 24, ellipsis: true,
      });
      text('Amount received', boxX + 10, 204, { size: 6.5, color: '#C7D7EA' });
      const figure = `${d.currency} ${d.amountText}`;
      let size = 18;
      doc.font('Helvetica-Bold');
      while (size > 10 && doc.fontSize(size).widthOfString(figure) > boxW - 20) size -= 0.5;
      text(figure, boxX + 10, 220, { size, bold: true, color: '#FFFFFF', width: boxW - 20, align: 'right', lineBreak: false });

      // Description
      text('Being', left, 255, { size: 6.5, color: muted });
      text(d.narration, left, 265, { size: 8.5, width, height: 22, ellipsis: true });
      rule(left, 290, right);
      text(
        d.pendingClearance
          ? 'Received subject to realisation of the cheque.'
          : 'Payment received with thanks.',
        left, 295, { size: 7.5, bold: true, color: d.pendingClearance ? '#B54708' : '#067647' },
      );

      // Signatures
      const signers: Array<[string, string]> = [
        ['Prepared by', d.createdBy || d.receivedBy],
        ['Received by', d.receivedFrom],
      ];
      const signW = width / signers.length;
      signers.forEach(([role, name], i) => {
        const x = left + i * signW + 6;
        const w = signW - 12;
        text(name, x, 338, { size: 8, bold: true, width: w, height: 10, ellipsis: true, align: 'center' });
        rule(x, 352, x + w, '#98A2B3');
        text(role, x, 356, { size: 6.5, color: muted, width: w, align: 'center' });
      });

      // Footer
      rule(left, 372, right, navy, 1);
      text(COMPANY.address, left, 378, { size: 6.5, color: muted, width, height: 16, align: 'center' });
      text(COMPANY.contacts.join('  |  '), left, 397, { size: 6.5, color: navy, width, align: 'center' });

      // Cut line at half page
      doc.save().dash(3, { space: 3 });
      rule(0, 420.9, doc.page.width, '#98A2B3', 0.5);
      doc.restore();

      doc.end();
    });
  }
}