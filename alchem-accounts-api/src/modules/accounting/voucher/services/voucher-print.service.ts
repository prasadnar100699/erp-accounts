// alchem-accounts-api/src/modules/accounting/voucher/services/voucher-print.service.ts
//
// One print service for Receipt / Payment / Contra / Journal vouchers.
// Same look as CashVoucherPrintService + CashReceiveVoucherPrintService:
// A4 landscape, bilingual (FR/EN) labels, logo + activities + address strip,
// bordered rows, signature block, footer contacts.
//
//   RECEIPT  (BANK_RECEIPT / CASH_RECEIPT)   -> Received In / Received From rows
//   PAYMENT  (BANK_PAYMENT / CASH_PAYMENT)   -> Paid From / Paid To rows
//   CONTRA                                   -> Transfer From / Transfer To rows
//   everything else (JOURNAL, REVERSAL, ...) -> Dr/Cr entries table (multi-page safe)
import { Injectable, Logger, NotFoundException, StreamableFile } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import * as fs from 'fs';
import * as path from 'path';
import PDFDocument from 'pdfkit';

import { JournalRepository } from '../repositories/journal.repository';
import { fetchUserNames } from '../../../../common/utils/user-key.util';
import { numberToWords } from '../../bank-slip/utils/number-to-words';

// ── Company letterhead (same source as the cash voucher prints) ───────────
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

type PrintKind = 'RECEIPT' | 'PAYMENT' | 'CONTRA' | 'JOURNAL';

interface KindConfig {
  title: string;
  noFr: string;
  noEn: string;
  /** Party rows (non-journal). side = which side of the entry feeds the row */
  rows: Array<{ side: 'Dr' | 'Cr'; fr: string; en: string }>;
  ack: string;
  /** Last signature column (counter-party). null = none */
  partySig: [string, string] | null;
  /** Which side's ledger names become the counter-party name in the signature */
  partySide: 'Dr' | 'Cr' | null;
}

const KINDS: Record<PrintKind, KindConfig> = {
  RECEIPT: {
    title: 'RECEIPT VOUCHER',
    noFr: 'BON DE RECETTE No.',
    noEn: 'Receipt Voucher No.',
    rows: [
      { side: 'Dr', fr: 'ENCAISSÉ DANS', en: 'Received In (Cash / Bank)' },
      { side: 'Cr', fr: 'REÇU DE', en: 'Received From (Ledger)' },
    ],
    ack: 'POUR ACQUIT:',
    partySig: ["Payer's Signature", 'Signature du déposant'],
    partySide: 'Cr',
  },
  PAYMENT: {
    title: 'PAYMENT VOUCHER',
    noFr: 'BON DE PAIEMENT No.',
    noEn: 'Payment Voucher No.',
    rows: [
      { side: 'Cr', fr: 'PAYÉ PAR', en: 'Paid From (Cash / Bank)' },
      { side: 'Dr', fr: 'BÉNÉFICIAIRE / NATURE', en: 'Paid To (Ledger)' },
    ],
    ack: 'POUR ACCORD:',
    partySig: ["Receiver's Signature", 'Signature du bénéficiaire'],
    partySide: 'Dr',
  },
  CONTRA: {
    title: 'CONTRA VOUCHER',
    noFr: 'BON DE VIREMENT INTERNE No.',
    noEn: 'Contra Voucher No.',
    rows: [
      { side: 'Cr', fr: 'DE (SOURCE)', en: 'Transfer From (Cash / Bank)' },
      { side: 'Dr', fr: 'VERS (DESTINATION)', en: 'Transfer To (Cash / Bank)' },
    ],
    ack: 'POUR ACCORD:',
    partySig: ['Received By', 'Reçu par'],
    partySide: null,
  },
  JOURNAL: {
    title: 'JOURNAL VOUCHER',
    noFr: "PIÈCE D'OPÉRATION No.",
    noEn: 'Journal Voucher No.',
    rows: [],
    ack: 'POUR ACCORD:',
    partySig: null,
    partySide: null,
  },
};

/** Titles for non-manual types that fall back to the journal layout */
const JOURNAL_TITLES: Record<string, string> = {
  JOURNAL: 'JOURNAL VOUCHER',
  REVERSAL: 'REVERSAL VOUCHER',
  SALES: 'SALES VOUCHER',
  CASH_SALES: 'CASH SALES VOUCHER',
  PURCHASE: 'PURCHASE VOUCHER',
  CREDIT_NOTE: 'CREDIT NOTE VOUCHER',
  DEBIT_NOTE: 'DEBIT NOTE VOUCHER',
};

interface PrintLine {
  drCr: 'Dr' | 'Cr';
  code: string;
  name: string;
  debit: number;
  credit: number;
}

interface PrintData {
  kind: PrintKind;
  title: string;
  voucherNo: string;
  dateText: string;
  reference: string;
  currency: string;
  totalDebit: number;
  totalCredit: number;
  amount: number;
  amountText: string;
  amountWords: string;
  narration: string;
  lines: PrintLine[];
  isDraft: boolean;
  postedBy: string;
}

// ── Page geometry (pre-scale units; doc.scale(SQRT2) maps to A4 landscape) ──
const L = 20;
const R = 575;
const W = R - L;
const CX = (L + R) / 2;
const TOP = 32;
const BOTTOM = 404;
const VX = 176; // value column x
const SIG_BOTTOM = 372;
const JOURNAL_SIG_TOP = 316;
const TABLE_LIMIT = 280; // last y a table row may start before totals/words/signature

@Injectable()
export class VoucherPrintService {
  private readonly logger = new Logger(VoucherPrintService.name);

  constructor(
    private readonly journalRepository: JournalRepository,
    @InjectDataSource('users') private readonly usersDs: DataSource,
  ) {}

  // ─────────────────────────────────────────────────────────────
  async generate(journalId: number): Promise<StreamableFile> {
    const data = await this.load(journalId);
    const pdf = await this.render(data);
    return new StreamableFile(pdf, {
      type: 'application/pdf',
      disposition: `inline; filename="${data.title.replace(/\s+/g, '_')}_${data.voucherNo}.pdf"`,
    });
  }

  // ─────────────────────────────────────────────────────────────
  // Data
  // ─────────────────────────────────────────────────────────────
  private async load(id: number): Promise<PrintData> {
    const j: any = await this.journalRepository
      .createQueryBuilder('journal')
      .leftJoinAndSelect('journal.lines', 'lines')
      .leftJoinAndSelect('lines.account', 'account')
      .where('journal.id = :id', { id })
      .orderBy('lines.id', 'ASC')
      .getOne();

    if (!j) throw new NotFoundException(`Voucher ${id} not found`);

    const type = String(j.voucher_type || 'JOURNAL').toUpperCase().trim();
    let kind: PrintKind = 'JOURNAL';
    if (['BANK_RECEIPT', 'CASH_RECEIPT', 'RECEIPT'].includes(type)) kind = 'RECEIPT';
    else if (['BANK_PAYMENT', 'CASH_PAYMENT', 'PAYMENT'].includes(type)) kind = 'PAYMENT';
    else if (type === 'CONTRA') kind = 'CONTRA';

    const lines: PrintLine[] = (j.lines || []).map((l: any) => {
      const debit = Number(l.debit || 0);
      const credit = Number(l.credit || 0);
      return {
        drCr: debit > 0 ? 'Dr' : 'Cr',
        code: l.account?.code ?? '',
        name: l.account?.name ?? `Account #${l.account_id}`,
        debit,
        credit,
      } as PrintLine;
    });

    const totalDebit = lines.reduce((s, l) => s + l.debit, 0);
    const totalCredit = lines.reduce((s, l) => s + l.credit, 0);
    const amount = Math.max(totalDebit, totalCredit);
    const currency = String(j.currency || 'BIF').toUpperCase();

    // Posted-by name (null for most manual posts, where user_id is 0)
    let postedBy = '';
    const postedKey = Number(j.posted_by);
    if (Number.isSafeInteger(postedKey) && postedKey > 0) {
      try {
        const names = await fetchUserNames(this.usersDs, [postedKey]);
        postedBy = names.get(postedKey) ?? `User #${postedKey}`;
      } catch (e) {
        this.logger.warn(`posted_by lookup failed: ${(e as Error).message}`);
      }
    }

    const cfg = KINDS[kind];
    const voucherNo = j.voucher_number || `JRN-${String(j.id).padStart(6, '0')}`;
    const reference = String(j.reference_number ?? '').trim();

    return {
      kind,
      title: kind === 'JOURNAL' ? JOURNAL_TITLES[type] ?? 'JOURNAL VOUCHER' : cfg.title,
      voucherNo,
      dateText: this.fmtDate(j.date),
      reference: reference && reference !== voucherNo ? reference : '',
      currency,
      totalDebit,
      totalCredit,
      amount,
      amountText: this.fmtNum(amount),
      amountWords: numberToWords(amount, currency),
      narration: j.description || '',
      lines,
      isDraft: !j.is_posted,
      postedBy,
    };
  }

  private fmtNum(n: number): string {
    // International million grouping (1,234,567.00) for consistent voucher prints.
    return Number(n || 0).toLocaleString('en-US', {
      useGrouping: true,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  private fmtDate(v: Date | string | null | undefined): string {
    if (!v) return '';
    if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) {
      const [y, m, d] = v.slice(0, 10).split('-');
      return `${d}/${m}/${y}`;
    }
    const d = v instanceof Date ? v : new Date(v);
    if (Number.isNaN(d.getTime())) return String(v);
    const p = (n: number) => String(n).padStart(2, '0');
    return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
  }

  private namesFor(d: PrintData, side: 'Dr' | 'Cr'): string {
    return [
      ...new Set(
        d.lines
          .filter((l) => (side === 'Dr' ? l.debit > 0 : l.credit > 0))
          .map((l) => l.name),
      ),
    ].join(', ');
  }

  // ─────────────────────────────────────────────────────────────
  // PDF (A4 landscape)
  // ─────────────────────────────────────────────────────────────
  private render(d: PrintData): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const cfg = KINDS[d.kind];
      const doc = new PDFDocument({
        size: 'A4',
        layout: 'landscape',
        margin: 0,
        info: { Title: `${d.title} ${d.voucherNo}` },
      });
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(Buffer.from(c)));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      // ── helpers ──────────────────────────────────────────────
      const rowLine = (ry: number) => doc.moveTo(L, ry).lineTo(R, ry).stroke();

      const label = (fr: string, en: string, ry: number, rh: number) => {
        const top = ry + Math.max(3, (rh - 17) / 2);
        doc.font('Helvetica-Bold').fontSize(7).text(fr, L + 6, top, { width: 160, lineBreak: false });
        doc.font('Helvetica').fontSize(6.5).text(en, L + 6, top + 9, { width: 160, lineBreak: false });
      };

      /** Page frame: title, border, logo, activities, address strip, watermark */
      const drawPage = () => {
        doc.scale(Math.SQRT2);

        if (d.isDraft) {
          doc.save();
          doc.rotate(-28, { origin: [CX, 220] });
          doc.fillColor('#999').fillOpacity(0.12).font('Helvetica-Bold').fontSize(90);
          doc.text('DRAFT', L, 175, { width: W, align: 'center', lineBreak: false });
          doc.restore();
        }

        doc.lineWidth(0.8).strokeColor('#000').fillColor('#000');
        doc.font('Helvetica-Bold').fontSize(12).text(d.title, L, 14, { width: W, align: 'center' });
        doc.rect(L, TOP, W, BOTTOM - TOP).stroke();

        if (fs.existsSync(COMPANY.logoPath)) {
          doc.image(COMPANY.logoPath, L + 8, TOP + 4, {
            fit: [220, 56],
            valign: 'center',
          });
        } else {
          this.logger.warn(`Logo not found at ${COMPANY.logoPath}`);
        }

        doc.font('Helvetica').fontSize(5.8);
        doc.text(COMPANY.activities.map((a) => `\u2022 ${a}`).join('\n'), 410, TOP + 6, {
          width: R - 410 - 4,
          lineGap: 1.5,
        });

        doc.moveTo(L, 96).lineTo(R, 96).stroke();
        doc.font('Helvetica').fontSize(5.2).text(COMPANY.address, L + 4, 99, {
          width: W - 8,
          align: 'center',
          lineBreak: false,
        });
        doc.moveTo(L, 108).lineTo(R, 108).stroke();
      };

      const drawFooter = () => {
        doc.font('Helvetica').fontSize(6.5).text(COMPANY.contacts.join('   |   '), L + 8, SIG_BOTTOM + 11, {
          width: W - 16,
          align: 'center',
        });
      };

      const drawSignatures = (sigTop: number) => {
        doc.font('Helvetica-Bold').fontSize(7).text(cfg.ack, L + 6, sigTop + 4, { lineBreak: false });

        const partyName = cfg.partySide ? this.namesFor(d, cfg.partySide) : '';
        const cols: Array<[string, string, string]> = [
          ['Prepared By', 'Préparé par', ''],
          ['Verified By', 'Vérifié par', ''],
          ['Approved By', 'Approuvé par', d.postedBy],
        ];
        if (cfg.partySig) cols.push([cfg.partySig[0], cfg.partySig[1], partyName]);

        const colW = W / cols.length;
        cols.forEach(([en, fr, name], i) => {
          const x = L + i * colW;
          if (i > 0) doc.moveTo(x, sigTop).lineTo(x, SIG_BOTTOM).stroke();
          doc.font('Helvetica-Bold').fontSize(7.5).text(en, x + 6, sigTop + 16, {
            width: colW - 12,
            lineBreak: false,
          });
          doc.font('Helvetica').fontSize(6).text(fr, x + 6, sigTop + 26, {
            width: colW - 12,
            lineBreak: false,
          });
          if (name) {
            doc.font('Helvetica-Oblique').fontSize(8).text(name, x + 6, SIG_BOTTOM - 14, {
              width: colW - 12,
              lineBreak: false,
              ellipsis: true,
            });
          }
        });
        rowLine(SIG_BOTTOM);
      };

      // ── Page 1 ───────────────────────────────────────────────
      drawPage();
      let y = 108;

      // Row 1: Voucher No + Date
      let h = 24;
      label(cfg.noFr, cfg.noEn, y, h);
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

      if (d.kind !== 'JOURNAL') {
        // ── Receipt / Payment / Contra: party rows ───────────────
        for (const row of cfg.rows) {
          h = 24;
          label(row.fr, row.en, y, h);
          doc.font('Helvetica-Bold').fontSize(9.5).text(this.namesFor(d, row.side) || '—', VX, y + 7, {
            width: R - VX - 6,
            height: 12,
            ellipsis: true,
          });
          y += h;
          rowLine(y);
        }

        // Amount
        h = 24;
        label('MONTANT', 'Amount', y, h);
        doc.font('Helvetica-Bold').fontSize(11).text(`${d.currency}  ${d.amountText}`, VX, y + 6, {
          width: R - VX - 6,
          lineBreak: false,
        });
        y += h;
        rowLine(y);

        // In words
        h = 30;
        label('NOUS DISONS', 'In Words', y, h);
        doc.font('Helvetica-Bold').fontSize(9).text(d.amountWords, VX, y + 5, {
          width: R - VX - 6,
          height: h - 6,
          ellipsis: true,
        });
        y += h;
        rowLine(y);

        // Narration
        h = 48;
        label('MOTIF', 'Narration', y, h);
        doc.font('Helvetica').fontSize(9).text(d.narration || '—', VX, y + 6, {
          width: R - VX - 6,
          height: h - 8,
          ellipsis: true,
          lineGap: 2,
        });
        y += h;
        rowLine(y);

        drawSignatures(y);
      } else {
        // ── Journal (and other system vouchers): entries table ──
        if (d.reference) {
          h = 22;
          label('RÉFÉRENCE', 'Reference', y, h);
          doc.font('Helvetica-Bold').fontSize(9.5).text(d.reference, VX, y + 6, {
            width: R - VX - 6,
            height: 12,
            ellipsis: true,
          });
          y += h;
          rowLine(y);
        }

        h = 30;
        label('MOTIF', 'Narration', y, h);
        doc.font('Helvetica').fontSize(8.5).text(d.narration || '—', VX, y + 4, {
          width: R - VX - 6,
          height: h - 6,
          ellipsis: true,
          lineGap: 1.5,
        });
        y += h;
        rowLine(y);

        // Column layout
        const cSr = 24;
        const cDc = 30;
        const cCode = 80;
        const cAmt = 90;
        const cName = W - cSr - cDc - cCode - cAmt * 2;
        const xs = [
          L,
          L + cSr,
          L + cSr + cDc,
          L + cSr + cDc + cCode,
          L + cSr + cDc + cCode + cName,
          L + cSr + cDc + cCode + cName + cAmt,
          R,
        ];

        const HEAD_H = 14;
        const ROW_H = 13;
        let tableTop = y;

        const drawTableHead = () => {
          tableTop = y;
          doc.rect(L, y, W, HEAD_H).fillAndStroke('#f0f0f0', '#000');
          doc.fillColor('#000').font('Helvetica-Bold').fontSize(6.5);
          doc.text('SR.', xs[0] + 3, y + 4, { width: cSr - 6, lineBreak: false });
          doc.text('DR/CR', xs[1] + 3, y + 4, { width: cDc - 6, lineBreak: false });
          doc.text('CODE', xs[2] + 3, y + 4, { width: cCode - 6, lineBreak: false });
          doc.text('PARTICULARS (LEDGER)', xs[3] + 3, y + 4, { width: cName - 6, lineBreak: false });
          doc.text(`DEBIT (${d.currency})`, xs[4], y + 4, { width: cAmt - 4, align: 'right', lineBreak: false });
          doc.text(`CREDIT (${d.currency})`, xs[5], y + 4, { width: cAmt - 4, align: 'right', lineBreak: false });
          y += HEAD_H;
        };

        const closeTableSegment = () => {
          // vertical separators for the rows drawn on this page
          for (let i = 1; i < xs.length - 1; i++) {
            doc.moveTo(xs[i], tableTop).lineTo(xs[i], y).stroke();
          }
        };

        drawTableHead();

        d.lines.forEach((ln, i) => {
          if (y + ROW_H > TABLE_LIMIT) {
            closeTableSegment();
            doc.addPage();
            drawPage();
            y = 108;
            doc.font('Helvetica-Oblique').fontSize(7.5).text(
              `${d.voucherNo}  \u2014  continued / suite`,
              L + 6,
              y + 6,
              { lineBreak: false },
            );
            y += 20;
            rowLine(y);
            drawTableHead();
          }

          doc.font('Helvetica').fontSize(7.5).fillColor('#000');
          doc.text(String(i + 1), xs[0] + 3, y + 3, { width: cSr - 6, lineBreak: false });
          doc.font('Helvetica-Bold').text(ln.drCr, xs[1] + 3, y + 3, { width: cDc - 6, lineBreak: false });
          doc.font('Helvetica').text(ln.code, xs[2] + 3, y + 3, {
            width: cCode - 6,
            lineBreak: false,
            ellipsis: true,
          });
          doc.text(ln.name, xs[3] + 3, y + 3, { width: cName - 6, lineBreak: false, ellipsis: true });
          doc.text(ln.debit > 0 ? this.fmtNum(ln.debit) : '\u2014', xs[4], y + 3, {
            width: cAmt - 4,
            align: 'right',
            lineBreak: false,
          });
          doc.text(ln.credit > 0 ? this.fmtNum(ln.credit) : '\u2014', xs[5], y + 3, {
            width: cAmt - 4,
            align: 'right',
            lineBreak: false,
          });
          y += ROW_H;
          doc.lineWidth(0.3).moveTo(L, y).lineTo(R, y).stroke().lineWidth(0.8);
        });

        // Totals row
        doc.rect(L, y, W, HEAD_H).fillAndStroke('#f8f8f8', '#000');
        doc.fillColor('#000').font('Helvetica-Bold').fontSize(8);
        doc.text('TOTAL', xs[3] + 3, y + 3.5, { width: cName - 6, align: 'right', lineBreak: false });
        doc.text(this.fmtNum(d.totalDebit), xs[4], y + 3.5, { width: cAmt - 4, align: 'right', lineBreak: false });
        doc.text(this.fmtNum(d.totalCredit), xs[5], y + 3.5, { width: cAmt - 4, align: 'right', lineBreak: false });
        y += HEAD_H;
        closeTableSegment();
        rowLine(y);

        // In words
        h = 22;
        label('NOUS DISONS', 'In Words', y, h);
        doc.font('Helvetica-Bold').fontSize(8.5).text(d.amountWords, VX, y + 4, {
          width: R - VX - 6,
          height: h - 5,
          ellipsis: true,
        });
        y += h;
        rowLine(y);

        drawSignatures(JOURNAL_SIG_TOP);
      }

      // Footer on the final page
      doc.lineWidth(0.8).strokeColor('#000').fillColor('#000');
      if (d.kind !== 'JOURNAL') {
        // frame/rows above end at y; extend the signature box to SIG_BOTTOM
        // (drawSignatures already draws the bottom line at SIG_BOTTOM)
      }
      drawFooter();

      doc.end();
    });
  }
}