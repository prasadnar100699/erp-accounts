// alchem-accounts-api/src/modules/accounting/voucher/services/voucher-print.service.ts
//
// One print service for Receipt / Payment / Contra / Journal vouchers.
// One shared A4 portrait layout for all voucher types:
//   header rows (No./Date, Type/Status, Source/Period, Currency/Posted On),
//   Reference, Narration, Amount in words, then the ledger table with
//   SR., DR/CR, CODE, PARTICULARS (LEDGER), DEBIT, CREDIT and AMOUNT columns,
//   followed by the signature block.
//
// Layout is content-driven: ledger rows, narration and amount-in-words measure
// their own text and grow to fit, so long ledger names never overlap the next row.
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
  // ── extra header details ──
  voucherTypeText: string;
}

// ── Page geometry: A4 portrait, voucher occupies the top part ──
const L = 20;
const R = 575;
const W = R - L;
const CX = (L + R) / 2;
const TOP = 32;
const VX = 176; // value column x
const SIG_H = 72; // height of the signature (POUR ACCORD) section
const FOOTER_H = 24; // space under the signature section for the contacts footer
const PAGE_LIMIT = 780; // lowest y the voucher frame may reach on A4

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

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
        name: String(l.account?.name ?? `Account #${l.account_id}`).replace(/\s+/g, ' ').trim(),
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
      voucherTypeText: this.titleCase(type),
    };
  }

  private titleCase(v: string): string {
    return String(v || '')
      .replace(/_/g, ' ')
      .toLowerCase()
      .replace(/\b\w/g, (c) => c.toUpperCase())
      .trim();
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

  private fmtDateTime(v: Date | string | null | undefined): string {
    if (!v) return '—';
    const d = v instanceof Date ? v : new Date(v);
    if (Number.isNaN(d.getTime())) return '—';
    const p = (n: number) => String(n).padStart(2, '0');
    return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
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
  // PDF (A4 portrait)
  // ─────────────────────────────────────────────────────────────
  private render(d: PrintData): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const cfg = KINDS[d.kind];

      const doc = new PDFDocument({
        size: 'A4',
        layout: 'portrait',
        margin: 0,
        info: { Title: `${d.title} ${d.voucherNo}` },
      });
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(Buffer.from(c)));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      // ── Ledger table column geometry (needed for measuring) ──
      const cSr = 22;
      const cDc = 30;
      const cCode = 52;
      const cAmt = 80;
      const cName = W - cSr - cDc - cCode - cAmt * 3;
      const xs = [
        L,
        L + cSr,
        L + cSr + cDc,
        L + cSr + cDc + cCode,
        L + cSr + cDc + cCode + cName,
        L + cSr + cDc + cCode + cName + cAmt,
        L + cSr + cDc + cCode + cName + cAmt * 2,
        R,
      ];
      const nameW = cName - 6;
      const codeW = cCode - 6;
      const valW = R - VX - 6;

      /** Cut text with "..." so it fits one line in the given width (current font). */
      const fitText = (t: string, w: number): string => {
        const s0 = String(t ?? '');
        if (doc.widthOfString(s0) <= w) return s0;
        let s = s0;
        while (s.length > 1 && doc.widthOfString(`${s}...`) > w) s = s.slice(0, -1);
        return `${s}...`;
      };

      // ── Dynamic layout: every block measures its own content ──
      const HEAD_H = 14;
      const TOTAL_H = 14;

      // Narration height
      doc.font('Helvetica').fontSize(8);
      const narrText = d.narration || '—';
      const narrH = clamp(doc.heightOfString(narrText, { width: valW, lineGap: 1 }) + 10, 26, 70);

      // Amount-in-words height
      doc.font('Helvetica-Bold').fontSize(7.2);
      const wordsH = clamp(doc.heightOfString(d.amountWords || ' ', { width: valW }) + 8, 30, 60);

      const fixedTop = 108 + 24 + 20 + (d.reference ? 20 : 0) + narrH + wordsH;
      const avail = PAGE_LIMIT - fixedTop - HEAD_H - TOTAL_H - SIG_H - FOOTER_H - 8;

      // Ledger rows: try font sizes from large to small until everything fits
      // WITHOUT truncating; wrapped names make their row taller.
      const measureRows = (pt: number): number[] =>
        d.lines.map((ln) => {
          doc.font('Helvetica').fontSize(pt);
          const nameH = doc.heightOfString(ln.name || ' ', { width: nameW });
          return Math.max(pt + 6, nameH + 5);
        });

      let fontPt = 7;
      let rowHs: number[] = [];
      let truncate = false;
      for (const pt of [7, 6.5, 6, 5.5]) {
        fontPt = pt;
        rowHs = measureRows(pt);
        if (rowHs.reduce((s, h) => s + h, 0) <= avail) break;
        if (pt === 5.5) truncate = true;
      }
      if (truncate) {
        // Too many lines even at the smallest size: single-line rows with "..." (never overlap).
        const each = d.lines.length ? clamp(Math.floor(avail / d.lines.length), 8, 11.5) : 11.5;
        rowHs = d.lines.map(() => each);
        fontPt = each <= 9 ? 5.5 : 6;
      }

      const rowsTotal = rowHs.reduce((s, h) => s + h, 0);
      const tableEnd = fixedTop + HEAD_H + rowsTotal + TOTAL_H;
      const SIG_BOTTOM = tableEnd + 4 + SIG_H;
      const BOTTOM = SIG_BOTTOM + FOOTER_H;

      // ── helpers ──────────────────────────────────────────────
      const rowLine = (ry: number) => doc.moveTo(L, ry).lineTo(R, ry).stroke();

      const label = (fr: string, en: string, ry: number, rh: number) => {
        const top = ry + Math.max(3, (rh - 17) / 2);
        doc.font('Helvetica-Bold').fontSize(7).text(fr, L + 6, top, { width: 160, lineBreak: false });
        doc.font('Helvetica').fontSize(6.5).text(en, L + 6, top + 9, { width: 160, lineBreak: false });
      };

      /** Page frame: title, border, logo, activities, address strip, watermark */
      const drawPage = () => {
        if (d.isDraft) {
          const cy = (TOP + BOTTOM) / 2;
          doc.save();
          doc.rotate(-28, { origin: [CX, cy] });
          doc.fillColor('#999').fillOpacity(0.12).font('Helvetica-Bold').fontSize(90);
          doc.text('DRAFT', L, cy - 45, { width: W, align: 'center', lineBreak: false });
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

        const cols: Array<[string, string, string]> = [
          ['Prepared By', 'Préparé par', ''],
          ['Verified By', 'Vérifié par', ''],
          ['Approved By', 'Approuvé par', d.postedBy],
        ];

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

      // ── One common ledger-based layout for EVERY voucher type ──
      drawPage();
      let y = 108;

      /** Two-cell row: left value at VX, right value at x=440 */
      const splitRow = (
        frL: string,
        enL: string,
        valL: string,
        frR: string,
        enR: string,
        valR: string,
        bigLeft = false,
      ) => {
        const rh = 24;
        label(frL, enL, y, rh);
        doc
          .font('Helvetica-Bold')
          .fontSize(bigLeft ? 10 : 9)
          .text(valL || '—', VX, y + (bigLeft ? 7 : 8), {
            width: 195,
            lineBreak: false,
            ellipsis: true,
          });
        doc.moveTo(375, y).lineTo(375, y + rh).stroke();
        doc.font('Helvetica-Bold').fontSize(7).text(frR, 381, y + 4, { lineBreak: false });
        doc.font('Helvetica').fontSize(6.5).text(enR, 381, y + 13, { lineBreak: false });
        doc.font('Helvetica-Bold').fontSize(9).text(valR || '—', 440, y + 8, {
          width: R - 440 - 4,
          lineBreak: false,
          ellipsis: true,
        });
        y += rh;
        rowLine(y);
      };

      splitRow(cfg.noFr, cfg.noEn, d.voucherNo, 'DATE', 'Date', d.dateText, true);

      // Voucher type (full-width row)
      let h = 20;
      label('TYPE DE BON', 'Voucher Type', y, h);
      doc.font('Helvetica-Bold').fontSize(9).text(d.voucherTypeText || '—', VX, y + 6, {
        width: valW,
        lineBreak: false,
        ellipsis: true,
      });
      y += h;
      rowLine(y);

      // Reference (when supplied)
      if (d.reference) {
        h = 20;
        label('RÉFÉRENCE', 'Reference', y, h);
        doc.font('Helvetica-Bold').fontSize(8.5).text(d.reference, VX, y + 5, {
          width: valW,
          height: 11,
          ellipsis: true,
        });
        y += h;
        rowLine(y);
      }

      // Narration (height follows the text)
      h = narrH;
      label('MOTIF', 'Narration', y, h);
      doc.font('Helvetica').fontSize(8).text(narrText, VX, y + 5, {
        width: valW,
        height: h - 7,
        ellipsis: true,
        lineGap: 1,
      });
      y += h;
      rowLine(y);

      // Amount in words (height follows the text)
      h = wordsH;
      label('NOUS DISONS', 'In Words', y, h);
      doc.font('Helvetica-Bold').fontSize(7.2).text(d.amountWords, VX, y + 3, {
        width: valW,
        height: h - 5,
        lineGap: 0,
        ellipsis: false,
      });
      y += h;
      rowLine(y);

      // ── Ledger table: SR | DR/CR | CODE | PARTICULARS | DEBIT | CREDIT | AMOUNT ──
      const tableTop = y;

      doc.rect(L, y, W, HEAD_H).fillAndStroke('#f0f0f0', '#000');
      doc.fillColor('#000').font('Helvetica-Bold').fontSize(6.2);
      doc.text('SR.', xs[0] + 3, y + 4, { width: cSr - 6, lineBreak: false });
      doc.text('DR/CR', xs[1] + 3, y + 4, { width: cDc - 6, lineBreak: false });
      doc.text('CODE', xs[2] + 3, y + 4, { width: cCode - 6, lineBreak: false });
      doc.text('PARTICULARS (LEDGER)', xs[3] + 3, y + 4, { width: cName - 6, lineBreak: false });
      doc.text(`DEBIT (${d.currency})`, xs[4], y + 4, { width: cAmt - 4, align: 'right', lineBreak: false });
      doc.text(`CREDIT (${d.currency})`, xs[5], y + 4, { width: cAmt - 4, align: 'right', lineBreak: false });
      doc.text(`AMOUNT (${d.currency})`, xs[6], y + 4, { width: cAmt - 4, align: 'right', lineBreak: false });
      y += HEAD_H;

      d.lines.forEach((ln, i) => {
        const rh = rowHs[i];

        // Text block of the (possibly wrapped) ledger name
        doc.font('Helvetica').fontSize(fontPt).fillColor('#000');
        const nameText = truncate ? fitText(ln.name, nameW) : ln.name;
        const nameH = truncate
          ? fontPt
          : doc.heightOfString(nameText, { width: nameW });
        const nameTop = y + Math.max(1, (rh - nameH) / 2);
        // Single-line cells are centred against the row
        const ty = y + Math.max(1, (rh - fontPt) / 2);

        doc.text(String(i + 1), xs[0] + 3, ty, { width: cSr - 6, lineBreak: false });
        doc.font('Helvetica-Bold').text(ln.drCr, xs[1] + 3, ty, { width: cDc - 6, lineBreak: false });
        doc.font('Helvetica').text(fitText(ln.code, codeW), xs[2] + 3, ty, {
          width: codeW,
          lineBreak: false,
        });

        // Ledger name: wraps inside its cell; the row has already been sized for it
        if (truncate) {
          doc.text(nameText, xs[3] + 3, nameTop, { width: nameW, lineBreak: false });
        } else {
          doc.text(nameText, xs[3] + 3, nameTop, { width: nameW });
        }

        doc.font('Helvetica').fontSize(fontPt);
        doc.text(ln.debit > 0 ? this.fmtNum(ln.debit) : '—', xs[4], ty, {
          width: cAmt - 4,
          align: 'right',
          lineBreak: false,
        });
        doc.text(ln.credit > 0 ? this.fmtNum(ln.credit) : '—', xs[5], ty, {
          width: cAmt - 4,
          align: 'right',
          lineBreak: false,
        });
        doc.font('Helvetica-Bold').text(this.fmtNum(Math.max(ln.debit, ln.credit)), xs[6], ty, {
          width: cAmt - 4,
          align: 'right',
          lineBreak: false,
        });

        y += rh;
        doc.lineWidth(0.3).moveTo(L, y).lineTo(R, y).stroke().lineWidth(0.8);
      });

      // Totals row
      doc.rect(L, y, W, TOTAL_H).fillAndStroke('#f8f8f8', '#000');
      doc.fillColor('#000').font('Helvetica-Bold').fontSize(7.5);
      doc.text('TOTAL', xs[3] + 3, y + 3.5, { width: cName - 6, align: 'right', lineBreak: false });
      doc.text(this.fmtNum(d.totalDebit), xs[4], y + 3.5, { width: cAmt - 4, align: 'right', lineBreak: false });
      doc.text(this.fmtNum(d.totalCredit), xs[5], y + 3.5, { width: cAmt - 4, align: 'right', lineBreak: false });
      doc.text(this.fmtNum(d.amount), xs[6], y + 3.5, { width: cAmt - 4, align: 'right', lineBreak: false });
      y += TOTAL_H;

      // Vertical table separators
      for (let i = 1; i < xs.length - 1; i++) {
        doc.moveTo(xs[i], tableTop).lineTo(xs[i], y).stroke();
      }
      rowLine(y);

      // Signatures start right after the ledger table; the frame ends below them.
      drawSignatures(y + 4);

      // Footer on the final page
      doc.lineWidth(0.8).strokeColor('#000').fillColor('#000');
      drawFooter();

      doc.end();
    });
  }
}