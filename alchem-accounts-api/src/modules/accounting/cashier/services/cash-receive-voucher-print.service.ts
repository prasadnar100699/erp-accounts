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
import { numberToWords } from '../../bank-slip/utils/number-to-words';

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
  banks: [
    ['BCB A/C No.: 131120-00100062846-02', 'IBB A/C No.: 701-0099301-93'],
    ['BANCOBU A/C No.: 301-00196020101-45', 'BGF A/C No.: 800/001/50/25074/1/92'],
    ['info@alchemburundi.com', 'www.alchemburundi.com'],
  ],
  logoPath:
    process.env.COMPANY_LOGO_PATH ||
    path.resolve(process.cwd(), 'storage', 'app-logo', 'alchem_logo_final.png'),
};

interface ReceiveVoucherData {
  voucherNo: string;
  dateText: string;
  ledgerName: string;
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
      currency,
      amountText: amount.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }),
      amountWords: numberToWords(amount, currency),
      receivedFrom,
      narration:
        row.narration || `Being cash received towards ${ctx.ledgerName}`,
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
        normalized === 'SI'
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
    const p = (n: number) => String(n).padStart(2, '0');
    return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  // ─────────────────────────────────────────────────────────────
  // PDF (A4 landscape)
  // ─────────────────────────────────────────────────────────────
  private render(d: ReceiveVoucherData): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        layout: 'landscape',
        margin: 0,
        info: { Title: `Cash_Receipt_Voucher_${d.voucherNo}` },
      });
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(Buffer.from(c)));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
      doc.scale(Math.SQRT2);

      const L = 20;
      const R = 575;
      const W = R - L;
      const CX = (L + R) / 2; // horizontal centre of the box
      const TOP = 32;
      const BOTTOM = 404;

      doc.lineWidth(0.8).strokeColor('#000').fillColor('#000');

      // Title + frame
      doc.font('Helvetica-Bold').fontSize(12).text('CASH RECEIPT VOUCHER', L, 14, {
        width: W,
        align: 'center',
      });
      doc.rect(L, TOP, W, BOTTOM - TOP).stroke();

      // ── Header: centred logo ──
      if (fs.existsSync(COMPANY.logoPath)) {
        const boxW = 220;
        const boxH = 56;
        doc.image(COMPANY.logoPath, CX - boxW / 2, TOP + 4, {
          fit: [boxW, boxH],
          align: 'center',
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

      // ── Address strip ──
      doc.moveTo(L, 96).lineTo(R, 96).stroke();
      doc.font('Helvetica').fontSize(5.2).text(COMPANY.address, L + 4, 99, {
        width: W - 8,
        align: 'center',
        lineBreak: false,
      });
      doc.moveTo(L, 108).lineTo(R, 108).stroke();

      // ── Rows ──
      const VX = 176; // value column x
      let y = 108;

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
      label('NATURE DE LA RECETTE', 'Ledger / Reference', y, h);
      doc.font('Helvetica-Bold').fontSize(9.5).text(d.ledgerName, VX, y + 7, {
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
        ['Received By (Cashier)', 'Encaissé par (Caissier)', d.receivedBy],
        ...(d.createdBy
          ? ([['Created By', 'Créé par', d.createdBy]] as Array<[string, string, string]>)
          : []),
        ...(d.approvedBy
          ? ([['Approved By', 'Approuvé par', d.approvedBy]] as Array<[string, string, string]>)
          : []),
        ["Payer's Signature", 'Signature du déposant', d.receivedFrom],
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
      const fx = [L + 8, L + 190, L + 395];
      COMPANY.banks.forEach((lines, i) => {
        doc.font('Helvetica').fontSize(6).text(lines.join('\n'), fx[i], sigBottom + 6, {
          width: 180,
          lineGap: 2,
        });
      });

      doc.end();
    });
  }
}