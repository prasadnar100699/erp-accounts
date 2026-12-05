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
    if (n >= 20) { parts.push(`${tens[Math.floor(n / 10)]}${n % 10 ? ` ${ones[n % 10]}` : ''}`); n %= 10; }
    if (n > 0) parts.push(ones[n]);
    return parts.join(' ');
  };
  const whole = Math.floor(Math.abs(Math.round(amount * 100) / 100));
  if (whole === 0) return 'Zero Only';
  const scales = [
    { value: 1_000_000_000, label: 'Billion' },
    { value: 1_000_000, label: 'Million' },
    { value: 1_000, label: 'Thousand' },
    { value: 1, label: '' },
  ];
  let remaining = whole;
  const words: string[] = [];
  for (const scale of scales) {
    const count = Math.floor(remaining / scale.value);
    if (count) {
      words.push(`${underThousand(count)}${scale.label ? ` ${scale.label}` : ''}`);
      remaining %= scale.value;
    }
  }
  return `${words.join(' ')} Only`;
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
  approvedBy: string;
}

interface ReceiveVoucherContext {
  ledgerName: string;
  invoiceNo: string;
  payerName: string;
  createdByKey: number | null;
  approvedByKey: number | null;
  approvedByName: string | null;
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

  // ─────────────────────────────────────────────────────────────
  async generate(
    cashTransactionId: number,
    payerOverride?: string,
  ): Promise<StreamableFile> {
    const row = await this.cashTxRepo.findById(cashTransactionId);
    if (!row) throw new NotFoundException('Cash transaction not found.');
    if (row.direction !== 'IN') {
      throw new BadRequestException(
        'Cash Receipt Voucher is only available for cash receives.',
      );
    }

    const ctx = await this.loadContext(
      row.source_type,
      Number(row.source_id),
      row.source_ref,
    );

    // Resolve all user names in one lookup
    const keys = [row.paid_by, ctx.createdByKey, ctx.approvedByKey].filter(
      (k): k is number => k != null,
    );
    const names = await fetchUserNames(this.usersDs, keys);
    const nameOf = (k: number | null | undefined) =>
      k != null ? (names.get(Number(k)) ?? `User #${k}`) : '';

    const amount = Number(row.local_amount ?? row.amount ?? 0);
    const currency = String(
      row.local_currency || row.currency_code || 'BIF',
    ).toUpperCase();

    const receivedFrom =
      payerOverride?.trim() ||
      row.receiver_name?.trim() ||
      ctx.payerName ||
      '—';

    const data: ReceiveVoucherData = {
      voucherNo: row.voucher_number || `CR-${row.id}`,
      dateText: this.fmtDateTime(row.payment_date),
      ledgerName: ctx.ledgerName,
      invoiceNo: ctx.invoiceNo,
      currency,
      amountText: amount.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }),
      amountWords: amountToInternationalWords(amount),
      receivedFrom,
      narration: [
        row.narration?.trim(),
        this.buildPaymentDetails(row),
      ].filter((value, index, all) => !!value && all.indexOf(value) === index).join(' | ')
        || `Being cash received towards ${ctx.ledgerName}`,
      receivedBy: nameOf(row.paid_by),
      createdBy: nameOf(ctx.createdByKey),
      approvedBy:
        ctx.approvedByName ??
        (ctx.approvedByKey != null
          ? names.get(Number(ctx.approvedByKey)) ?? ''
          : ''),
    };

    const pdf = await this.render(data);
    return new StreamableFile(pdf, {
      type: 'application/pdf',
      disposition: `inline; filename="Cash_Receipt_Voucher_${data.voucherNo}.pdf"`,
    });
  }

  private buildPaymentDetails(row: any): string {
    const mode = String(row.payment_mode_name || '').trim();
    if (!mode || mode.toUpperCase() === 'CASH') return '';
    const reference = row.cheque_no || row.cheque_number || row.reference_no || row.transaction_id;
    const details = [
      `Payment Mode: ${mode}`,
      reference ? `Cheque / Reference / Transaction ID: ${reference}` : '',
      row.instrument_date ? `Cheque Date: ${this.fmtDateOnly(row.instrument_date)}` : '',
    ].filter(Boolean);
    return details.join(' | ');
  }

  private fmtDateOnly(value: Date | string): string {
    const d = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(d.getTime())) return String(value ?? '');
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Bujumbura', day: '2-digit', month: '2-digit', year: 'numeric',
    }).format(d);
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
      approvedByKey: null,
      approvedByName: null,
    };

    const toKey = (v: any) =>
      v != null && Number.isSafeInteger(Number(v)) && Number(v) > 0
        ? Number(v)
        : null;

    try {
      const normalized = String(sourceType || '').toUpperCase().trim();
      if (
        normalized === 'CASH_SALES_INVOICE' ||
        normalized === 'SALES_INVOICE' ||
        normalized === 'SI' ||
        normalized === 'CASH_SALES_RECEIVE'
      ) {
        const rows = await this.salesDs.query(
          `
          SELECT
            sh.sales_inv_no,
            sh.user_id,
            sh.approval_status,
            sh.pending_by,
            cm.client_name
          FROM sales_head sh
          LEFT JOIN client_master cm ON cm.client_id = sh.client_id
          WHERE sh.sales_inv_id = ?
          LIMIT 1
          `,
          [sourceId],
        );

        const x = rows?.[0];
        if (x) {
          const pendingBy = String(x.pending_by ?? '').trim();
          const isApproved =
            String(x.approval_status ?? '').trim().toUpperCase() === 'APPROVED';
          const pendingByKey = isApproved ? toKey(pendingBy) : null;

          return {
            ledgerName: 'Cash In Hand',
            invoiceNo: x.sales_inv_no || sourceRef || '',
            payerName: x.client_name || '',
            createdByKey: toKey(x.user_id),
            approvedByKey: pendingByKey,
            approvedByName:
              isApproved && pendingBy && pendingByKey == null ? pendingBy : null,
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

  private fmtDateTime(v: Date | string): string {
    const d = v instanceof Date ? v : new Date(v);
    if (Number.isNaN(d.getTime())) return String(v ?? '');
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Bujumbura',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(d).replace(',', '');
  }
  // ─────────────────────────────────────────────────────────────
  // PDF (A5 landscape - default print page size)
  // ─────────────────────────────────────────────────────────────
  private render(d: ReceiveVoucherData): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',            // full sheet, portrait
        layout: 'portrait',
        margin: 0,
        info: { Title: `Cash_Receipt_Voucher_${d.voucherNo}` },
      });
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(Buffer.from(c)));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const L = 20;
      const R = 575;
      const W = R - L;
      const CX = (L + R) / 2; // horizontal centre of the box
      const TOP = 32;
      const BOTTOM = 404;

      doc.lineWidth(0.8).strokeColor('#000').fillColor('#000');

      // Title + frame
      doc.font('Helvetica-Bold').fontSize(12).text('RECEIPT VOUCHER', L, 14, {
        width: W,
        align: 'center',
      });
      doc.rect(L, TOP, W, BOTTOM - TOP).stroke();

      // ── Header: centred logo ──
      // ── Header: logo (left) ──
      if (fs.existsSync(COMPANY.logoPath)) {
        const boxW = 220;
        const boxH = 56;
        doc.image(COMPANY.logoPath, L + 8, TOP + 4, {
          fit: [boxW, boxH],
          valign: 'center',
        });
      } else {
        this.logger.warn(`Logo not found at ${COMPANY.logoPath}`);
      }

      // ── Header: activities (right, small) ──
      doc.font('Helvetica').fontSize(5.8);
      doc.text(COMPANY.activities.map((a) => `\u2022 ${a}`).join('\n'), 410, TOP + 6, {
        width: R - 410 - 4,
        lineGap: 1.5,
      });

      // ── Company details strip: address, NIF, phone, email and website ──
      doc.moveTo(L, 96).lineTo(R, 96).stroke();
      doc.font('Helvetica').fontSize(5.2).text(COMPANY.address, L + 4, 98, {
        width: W - 8,
        align: 'center',
        lineBreak: false,
      });
      doc.font('Helvetica').fontSize(5.2).text(COMPANY.contacts.join('   |   '), L + 4, 105, {
        width: W - 8,
        align: 'center',
        lineBreak: false,
      });
      doc.moveTo(L, 114).lineTo(R, 114).stroke();

      // ── Rows ──
      const VX = 176; // value column x
      let y = 114;

      const label = (fr: string, en: string, ry: number, rh: number) => {
        const top = ry + Math.max(3, (rh - 17) / 2);
        doc.font('Helvetica-Bold').fontSize(7).text(fr, L + 6, top, { width: 160, lineBreak: false });
        doc.font('Helvetica').fontSize(6.5).text(en, L + 6, top + 9, { width: 160, lineBreak: false });
      };
      const rowLine = (ry: number) => doc.moveTo(L, ry).lineTo(R, ry).stroke();

      // Row 1: Voucher No + Date
      let h = 24;
      label('BON DE RECETTE No.', 'Receipt Voucher No.', y, h);
      doc.font('Helvetica-Bold').fontSize(10).text(d.voucherNo, VX, y + 7, {
        width: 195,
        height: 12,
        ellipsis: true,
      });
      doc.moveTo(375, y).lineTo(375, y + h).stroke();
      doc.font('Helvetica-Bold').fontSize(7).text('DATE', 381, y + 4, { lineBreak: false });
      doc.font('Helvetica').fontSize(6.5).text('Date', 381, y + 13, { lineBreak: false });
      doc.font('Helvetica-Bold').fontSize(9).text(d.dateText, 415, y + 8, {
        width: R - 415 - 4,
        lineBreak: false,
      });
      y += h;
      rowLine(y);

      // Row 2: Ledger name / Nature of receipt
      h = 24;
      label('TYPE', 'Receipt Type', y, h);
      const receiptTypeText = d.invoiceNo
        ? `Against Invoice: ${d.invoiceNo}`
        : d.ledgerName;
      doc.font('Helvetica-Bold').fontSize(9.5).text(receiptTypeText, VX, y + 7, {
        width: R - VX - 6,
        height: 12,
        ellipsis: true,
      });
      y += h;
      rowLine(y);

      // Row 3: Amount
      h = 24;
      label('MONTANT', 'Amount', y, h);
      doc.font('Helvetica-Bold').fontSize(11).text(`${d.currency}  ${d.amountText}`, VX, y + 6, {
        width: R - VX - 6,
        lineBreak: false,
      });
      y += h;
      rowLine(y);

      // Row 4: In words (wraps)
      h = 30;
      label('NOUS DISONS', 'In Words', y, h);
      doc.font('Helvetica-Bold').fontSize(9).text(d.amountWords, VX, y + 5, {
        width: R - VX - 6,
        height: h - 6,
        ellipsis: true,
      });
      y += h;
      rowLine(y);

      // Row 5: Received From (payer)
      h = 24;
      label('REÇU DE', "Received From (Payer's Name)", y, h);
      doc.font('Helvetica-Bold').fontSize(9.5).text(d.receivedFrom, VX, y + 7, {
        width: R - VX - 6,
        height: 12,
        ellipsis: true,
      });
      y += h;
      rowLine(y);

      // Row 6: Narration (wraps)
      h = 48;
      label('MOTIF', 'Narration', y, h);
      doc.font('Helvetica').fontSize(9).text(d.narration, VX, y + 6, {
        width: R - VX - 6,
        height: h - 8,
        ellipsis: true,
        lineGap: 2,
      });
      y += h;
      rowLine(y);

      // ── Signature block ──
      const sigTop = y;
      const sigBottom = 372;
      doc.font('Helvetica-Bold').fontSize(7).text('POUR ACQUIT:', L + 6, sigTop + 4, { lineBreak: false });

      const cols: Array<[string, string, string]> = [
        ['Received By', "Cashier's Name & Signature", d.receivedBy],
        ['Verified / Approved By', 'Authorized Person', d.approvedBy],
        ['Received From', "Payer's Name & Signature", d.receivedFrom],
      ];
      const colW = W / cols.length;
      cols.forEach(([en, fr, name], i) => {
        const x = L + i * colW;
        if (i > 0) doc.moveTo(x, sigTop).lineTo(x, sigBottom).stroke();
        doc.font('Helvetica-Bold').fontSize(7.5).text(en, x + 6, sigTop + 16, {
          width: colW - 12,
          lineBreak: false,
        });
        doc.font('Helvetica').fontSize(6).text(fr, x + 6, sigTop + 26, {
          width: colW - 12,
          lineBreak: false,
        });
        if (name) {
          doc.font('Helvetica-Oblique').fontSize(8).text(name, x + 6, sigBottom - 14, {
            width: colW - 12,
            lineBreak: false,
            ellipsis: true,
          });
        }
      });
      rowLine(sigBottom);

      // ── Footer ──
      doc.font('Helvetica').fontSize(6.5).text(
        COMPANY.contacts.join('   |   '),
        L + 8,
        sigBottom + 11,
        {
          width: W - 16,
          align: 'center',
        },
      );

      doc.end();
    });
  }
}