// templates/ibb-slip.ts
//
// INTERBANK BURUNDI "ORDRE DE PAIEMENT / PAYMENT ORDER" – laid out to match the
// bank's official form (design space 920 wide, scaled to the A4 page width).
// Each filled-in value stays inside its own cell: it shrinks to fit, wraps,
// and is truncated with an ellipsis only as a last resort.
import * as fs from 'fs';
import * as path from 'path';
import { BaseSlip } from './base-slip';
import { SlipData } from '../interfaces/slip-data.interface';
import type { PdfDoc } from '../interfaces/pdf-doc.type';

const BLACK = '#000000';
const DESIGN_W = 920;
const LOGO_FILE = 'ibb_bank.png';

type Align = 'left' | 'center' | 'right';

export class IBBSlip extends BaseSlip {
  readonly bankCode = 'IBB';
  readonly templateNo = 2;

  getEmptyData(): SlipData {
    return {
      currency: '',
      amount_figures: '',
      amount_letters: '',
      beneficiary_name: '',
      beneficiary_address: '',
      beneficiary_bank: '',
      account_iban: '',
      swift_bic: '',
      motif: '',
      date: '',
      sender_name: '',
      sender_address: '',
      sender_account: '',
      bif_account: '',
      license_no: '',
      invoice_number: '',
      receipt_no: '',
    };
  }

  draw(doc: PdfDoc, data: SlipData): void {
    doc.page.margins.bottom = 0; // we place everything; never paginate

    const s = doc.page.width / DESIGN_W;
    const X = (v: number) => v * s;
    const Y = (v: number) => v * s;
    const S = (v: number) => v * s;

    const str = (v: unknown): string => (v == null ? '' : String(v).trim());
    const money = (v: unknown): string => {
      const t = str(v);
      if (!t) return '';
      const n = Number(t.replace(/,/g, ''));
      return Number.isFinite(n)
        ? n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        : t;
    };

    // ── Field values (resolved once) ────────────────────────────────────────
    const currency = str(data.currency);
    const figures = money(data.amount_figures);
    const amountText = [currency, figures].filter(Boolean).join(' ');
    const amountLetters = str(data.amount_letters);

    const beneficiary = [str(data.beneficiary_name), str(data.beneficiary_address)]
      .filter(Boolean)
      .join('\n');
    const bankLines = [
      `Account: ${str(data.account_iban)}`,
      `Bank : ${str(data.beneficiary_bank)}`,
      `Swift Code: ${str(data.swift_bic)}`,
    ].join('\n');

    const motif = str(data.motif) || str(data.invoice_number);
    const details = [motif, amountText, str(data.license_no) ? `Licence No: ${str(data.license_no)}` : '']
      .filter(Boolean)
      .join(', ');

    const date = str(data.date);
    const principal = [
      str(data.sender_name).toUpperCase() || 'ALCHEM INDUSTRIES',
      str(data.sender_address) || '13, rue de la victoire, P.O. Box 2491 Bujumbura, Burundi',
    ].join('\n');
    const senderAccount = str(data.sender_account);
    const bifAccount = str(data.bif_account);

    // ── primitives ──────────────────────────────────────────────────────────
    const line = (x1: number, y1: number, x2: number, y2: number, w = 0.8) => {
      doc.save().lineWidth(w).strokeColor(BLACK).moveTo(X(x1), Y(y1)).lineTo(X(x2), Y(y2)).stroke().restore();
    };
    const rect = (x: number, y: number, w: number, h: number, lw = 0.8) => {
      doc.save().lineWidth(lw).strokeColor(BLACK).rect(X(x), Y(y), S(w), S(h)).stroke().restore();
    };

    /** Printed label; (x, yMid) = left edge / vertical centre in design px, size in pt. */
    const lbl = (
      t: string, x: number, yMid: number, pt: number, font: string,
      o: { maxW?: number; color?: string } = {},
    ) => {
      let fs2 = pt;
      doc.font(font).fontSize(fs2);
      if (o.maxW) {
        while (fs2 > 4 && doc.widthOfString(t) > S(o.maxW)) {
          fs2 -= 0.2;
          doc.fontSize(fs2);
        }
      }
      doc.fillColor(o.color ?? BLACK).text(t, X(x), Y(yMid) - fs2 * 0.5, { lineBreak: false });
      doc.fillColor(BLACK);
    };

    /** Printed label scaled so it spans exactly `width` design px. */
    const lblFit = (t: string, x: number, yMid: number, width: number, font: string) => {
      doc.font(font).fontSize(10);
      const f = (S(width) / doc.widthOfString(t)) * 10;
      doc.fontSize(f).fillColor(BLACK).text(t, X(x), Y(yMid) - f * 0.5, { lineBreak: false });
    };

    /** Filled-in value inside a cell: shrink → wrap → ellipsis. Size/min in pt. */
    const block = (
      text: string, x: number, y: number, w: number, h: number,
      o: { size?: number; min?: number; font?: string; align?: Align; lineGap?: number } = {},
    ) => {
      if (!text) return;
      const bx = X(x) + 5;
      const bw = S(w) - 10;
      const bh = S(h) - 6;
      const lineGap = o.lineGap ?? 0;
      let f = o.size ?? 10;
      const min = o.min ?? 5.5;
      doc.font(o.font ?? 'Times-Roman').fontSize(f);
      while (f > min && doc.heightOfString(text, { width: bw, lineGap }) > bh) {
        f -= 0.25;
        doc.fontSize(f);
      }
      const th = Math.min(doc.heightOfString(text, { width: bw, lineGap }), bh);
      doc.fillColor(BLACK).text(text, bx, Y(y) + 3 + (bh - th) / 2, {
        width: bw,
        height: bh,
        align: o.align ?? 'left',
        lineGap,
        ellipsis: true,
      });
    };

    // ── Header: logo + bank name + titles ───────────────────────────────────
    // Larger logo (icon + R.C. / B.P. lines)
    this.drawBankLogo(doc, X(60), Y(55), S(210), S(155));

    // Bank name sits to the right of the logo
    lblFit('INTERBANK BURUNDI s. a.', 290, 110, 200, 'Times-Bold');

    // Titles a little lower so they clear the taller logo
    lblFit("ORDRE DE PAIEMENT A L'INTERBANK BURUNDI", 290, 195, 420, 'Times-Bold');
    lblFit('PAYMENT ORDER TO INTERBANK BURUNDI', 290, 223, 370, 'Times-BoldItalic');
    line(290, 232, 660, 232, 0.8);

    // ── Main table frame ────────────────────────────────────────────────────
    const TX = 78, TW = 769, LABEL_X = 276;
    const rows = [265, 322, 377, 457, 521, 578, 638, 697, 752];
    rect(TX, rows[0], TW, rows[8] - rows[0], 0.9);
    rows.slice(1, -1).forEach((y) => line(TX, y, TX + TW, y));
    line(LABEL_X, rows[0], LABEL_X, rows[8]);
    line(465, rows[0], 465, rows[1]);  // Monnaie row: amount cell
    line(466, rows[5], 466, rows[6]);  // Date | Signature

    const label2 = (i: number, fr: string, en: string) => {
      const mid = (rows[i] + rows[i + 1]) / 2;
      lbl(fr, 82, mid - 9.5, 10, 'Times-Roman', { maxW: 188 });
      lbl(en, 82, mid + 9.5, 10, 'Times-Italic', { maxW: 188 });
    };
    label2(0, 'Monnaie', 'Currency');
    label2(1, 'Beneficiaire & Adresse', 'Beneficiary & Address');
    label2(2, 'Banque & N° de Compte', 'Bank & A/C number');
    label2(3, 'Montant en lettres', 'Amount in block letters');
    label2(4, 'Details du Paiement', 'Payment details');
    label2(5, 'Date & Signature', 'Date & Signature');
    label2(6, "Donneur d'ordre", 'Principal');
    label2(7, 'Numero de Compte', 'Account number');

    // Column 2 of the first row
    lbl('Montant en chiffres', 281, 285, 10, 'Times-Roman', { maxW: 180 });
    lbl('Amount in figures', 281, 304, 10, 'Times-Italic', { maxW: 180 });

    // ── Values ──────────────────────────────────────────────────────────────
    const VX = LABEL_X, VW = TX + TW - LABEL_X;
    block(amountText, 465, rows[0], 382, rows[1] - rows[0], { size: 11, font: 'Times-Bold' });
    block(beneficiary, VX, rows[1], VW, rows[2] - rows[1], { size: 10.5, lineGap: 2 });
    block(bankLines, VX, rows[2], VW, rows[3] - rows[2], { size: 10.5, lineGap: 3 });
    block(amountLetters, VX, rows[3], VW, rows[4] - rows[3], { size: 10, font: 'Times-Bold', lineGap: 1 });
    block(details, VX, rows[4], VW, rows[5] - rows[4], { size: 10.5 });
    block(date, VX, rows[5], 466 - VX, rows[6] - rows[5], { size: 11, align: 'center' });
    block(principal, VX, rows[6], VW, rows[7] - rows[6], { size: 10.5, lineGap: 3 });
    block(senderAccount, VX, rows[7], VW, rows[8] - rows[7], { size: 11 });

    // ── Frais et commissions ────────────────────────────────────────────────
    lbl(`Frais et commissions : ${bifAccount}`.trimEnd(), 277, 763, 8, 'Helvetica', { maxW: 570 });

    // ── French notice + charge options ──────────────────────────────────────
    lbl("_ Cet ordre de Paiement ne peut etre remis d'une tierce personne.La Banque se reserve le droit de ne",
      80, 787, 8, 'Helvetica', { maxW: 700 });
    lbl('pas executer les ordres de paiement portant des ratures, surcharges ou des traces des gommage.',
      92, 803, 8, 'Helvetica', { maxW: 700 });
    lbl('Les frais lies sur ce transfert sont a charge:', 92, 819, 8, 'Helvetica', { maxW: 700 });

    lbl("- Du donneur d'ordre", 277, 860, 10, 'Times-Roman');
    lbl('- Du beneficiaire', 277, 881, 10, 'Times-Roman');
    rect(465, 848, 98, 45);
    line(465, 870, 563, 870);
    lbl('Yes', 469, 859, 8, 'Helvetica'); // charges borne by the principal, as on the form

    // ── English notice + charge options ─────────────────────────────────────
    lbl('_ This order Payment should not be submitted to a third party person. The Bank remains in the full',
      80, 925, 8, 'Helvetica', { maxW: 700 });
    lbl('right to not carry out orders to payment with deletions, additions or gumming traces. All charges on',
      92, 941, 8, 'Helvetica', { maxW: 700 });
    lbl('this transfer is incumbent on:', 92, 957, 8, 'Helvetica', { maxW: 700 });

    lbl('- The beneficiary', 277, 988, 8, 'Helvetica-Oblique');
    lbl('- The principal', 277, 1008, 8, 'Helvetica-Oblique');
    rect(465, 977, 98, 41);
    line(465, 997, 563, 997);
    lbl('Yes', 469, 1007, 8, 'Helvetica');
  }

  // ── Bank logo from storage/bank_logos (falls back to the vector mark) ─────
  private drawBankLogo(doc: PdfDoc, x: number, y: number, w: number, h: number): void {
    const candidates = [
      ...(process.env.BANK_LOGO_DIR
        ? [path.resolve(process.env.BANK_LOGO_DIR, LOGO_FILE)]
        : []),
      path.resolve(process.cwd(), 'storage', 'bank_logos', LOGO_FILE),
      path.resolve(process.cwd(), 'alchem-accounts-api', 'storage', 'bank_logos', LOGO_FILE),
      path.resolve(__dirname, '..', '..', '..', '..', '..', 'storage', 'bank_logos', LOGO_FILE),
    ];
    const file = candidates.find((candidate) => fs.existsSync(candidate));
    if (!file) {
      throw new Error(`IBB bank logo not found. Checked: ${candidates.join(', ')}`);
    }

    doc.image(file, x, y, { fit: [w, h] });
  }
}