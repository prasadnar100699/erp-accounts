// templates/bancobu-slip.ts
//
// Bancobu "Ordre de Paiement / Payment Orders Form" – laid out to match the
// bank's pre-printed payment order (green/black bilingual form).
// Coordinates below are measured from the scanned form (design space ~1467 x 1006)
// and scaled uniformly into the printable area (A4 minus PAGE margins), so the
// proportions stay faithful to the original.
//
// Filled-in values never leave their field: they shrink to a minimum readable
// size first, then word-wrap (upwards from the rule they sit on, or across the
// next rule where the form has one), and finally truncate with an ellipsis.
import { BaseSlip } from './base-slip';
import { SlipData } from '../interfaces/slip-data.interface';

const GREEN = '#3fae52';
const GREEN_TXT = '#2e9a45';
const BLACK = '#000000';
const INK = '#0b2a6f'; // filled-in values
const GOLD = '#b8975a';
const TAN = '#e0c777';

// Bounding box of the artwork in the scan (design px): left-most ink = 78,
// right-most ink = 1545, top (logo) = 28, bottom (green block) = 1034.
const OX = 78;
const OY = 28;
const FORM_W = 1467;
const FORM_H = 1006;

type SlipDataEx = SlipData & { beneficiary_country?: string | null };
type Row = [number, number, number]; // [x1, x2, lineY] in design px

export class BancobuSlip extends BaseSlip {
  readonly bankCode = 'BANCOBU';
  readonly templateNo = 7;

  /** Blank slip: every field is an empty string. */
  getEmptyData(): SlipData {
    return {
      receipt_no: '',
      currency: '',
      amount_figures: '',
      amount_letters: '',
      sender_name: '',
      sender_address: '',
      sender_phone: '',
      sender_email: '',
      sender_account: '',
      beneficiary_name: '',
      beneficiary_address: '',
      beneficiary_bank: '',
      account_iban: '',
      swift_bic: '',
      motif: '',
      license_no: '',
      bif_account: '',
      invoice_number: '',
      date: '',
    };
  }

  draw(doc: PDFKit.PDFDocument, data: SlipData): void {
    // We position everything ourselves; never let PDFKit paginate.
    doc.page.margins.bottom = 0;

    const d = data as SlipDataEx;
    const M = this.pageMargin;

    // Uniform scale: fit the printable width, but never exceed the printable height.
    const sW = (doc.page.width - M * 2) / FORM_W;
    const sH = (doc.page.height - M * 2) / FORM_H;
    const s = Math.min(sW, sH);

    const px = (v: number) => M + (v - OX) * s;
    const py = (v: number) => M + (v - OY) * s; // top of artwork sits exactly on the top margin
    const ps = (v: number) => v * s;

    const str = (v: unknown): string => (v == null ? '' : String(v).trim());

    // ── Field variables ─────────────────────────────────────────────────────
    const receipt_no = str(d.receipt_no);
    const currency = str(d.currency);
    const amount_figures = str(d.amount_figures);
    const amount_letters = str(d.amount_letters);

    const sender_name = str(d.sender_name);
    const sender_address = str(d.sender_address);
    const sender_phone = str(d.sender_phone);
    const sender_account = str(d.sender_account);

    const beneficiary_name = str(d.beneficiary_name);
    const beneficiary_address = str(d.beneficiary_address);
    const beneficiary_bank = str(d.beneficiary_bank);
    const account_iban = str(d.account_iban);
    const swift_bic = str(d.swift_bic);

    const motif = str(d.motif);
    const license_no = str(d.license_no);
    const date = str(d.date);

    // ── primitives ──────────────────────────────────────────────────────────
    const solidLine = (x1: number, x2: number, y: number, color = GREEN, w = 1.6) => {
      doc.save().lineWidth(w).strokeColor(color).moveTo(px(x1), py(y)).lineTo(px(x2), py(y)).stroke().restore();
    };

    const dashed = (x1: number, x2: number, y: number) => {
      doc
        .save()
        .lineWidth(0.6)
        .strokeColor('#444444')
        .dash(1.6, { space: 1.6 })
        .moveTo(px(x1), py(y))
        .lineTo(px(x2), py(y))
        .stroke()
        .undash()
        .restore();
    };

    /** French label (black) + English label (green) on one line; shrinks to maxW if given. */
    const bi = (
      fr: string,
      en: string,
      x: number,
      y: number,
      size = 8.4,
      frBold = false,
      maxW?: number,
    ) => {
      const X = px(x);
      const Y = py(y);
      const frFont = frBold ? 'Helvetica-Bold' : 'Helvetica';
      let fs = size;
      if (maxW !== undefined) {
        doc.font(frFont).fontSize(size);
        const wFr = doc.widthOfString(fr + ' ');
        doc.font('Helvetica').fontSize(size);
        const total = wFr + doc.widthOfString(en);
        if (total > ps(maxW)) fs = Math.max(6, (size * ps(maxW)) / total);
      }
      doc.font(frFont).fontSize(fs).fillColor(BLACK);
      doc.text(fr, X, Y, { lineBreak: false });
      const w = doc.widthOfString(fr + ' ');
      doc.font('Helvetica').fontSize(fs).fillColor(GREEN_TXT);
      doc.text(en, X + w, Y, { lineBreak: false });
      const endX = x + (w + doc.widthOfString(en)) / s;
      doc.fillColor(BLACK);
      return endX;
    };

    const plain = (
      t: string,
      x: number,
      y: number,
      o: { size?: number; color?: string; bold?: boolean; width?: number; align?: 'left' | 'center' | 'right' } = {},
    ) => {
      doc
        .font(o.bold ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(o.size ?? 8.4)
        .fillColor(o.color ?? BLACK)
        .text(t, px(x), py(y), {
          lineBreak: false,
          width: o.width !== undefined ? ps(o.width) : undefined,
          align: o.align ?? 'left',
        });
      doc.fillColor(BLACK);
    };

    /** Largest font size (<= size, >= min) at which `t` fits in `widthPt`. */
    const fitSize = (t: string, widthPt: number, size: number, bold = true, min = 6): number => {
      let fs = size;
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(fs);
      while (fs > min && doc.widthOfString(t) > widthPt) {
        fs -= 0.25;
        doc.fontSize(fs);
      }
      return fs;
    };

    /** Value centred horizontally inside a box, shrinking to fit the box width. */
    const boxVal = (t: string, x: number, y: number, w: number, size = 10) => {
      if (!t) return;
      const fs = fitSize(t, ps(w) - 8, size, true, 5.5);
      doc.font('Helvetica-Bold').fontSize(fs).fillColor(INK);
      doc.text(t, px(x), py(y), { lineBreak: false, width: ps(w), align: 'center' });
      doc.fillColor(BLACK);
    };

    /**
     * Filled-in value sitting on a dashed rule.
     *  1. one line, shrinking down to a readable minimum;
     *  2. otherwise word-wrapped UPWARDS from the rule (max `maxLines`);
     *  3. anything beyond that is cut with an ellipsis – never printed outside the field.
     */
    const val = (
      text: string | null | undefined,
      x1: number,
      x2: number,
      lineY: number,
      size = 9,
      maxLines = 2,
    ) => {
      const t = str(text);
      if (!t) return;
      const w = ps(x2 - x1) - 4;
      const minFs = Math.max(6.5, size * 0.72);
      const fs = fitSize(t, w, size, true, minFs);
      const x = px(x1) + 2;

      doc.font('Helvetica-Bold').fontSize(fs).fillColor(INK);
      if (doc.widthOfString(t) <= w) {
        doc.text(t, x, py(lineY) - fs - 1.5, { lineBreak: false });
      } else {
        const lh = doc.currentLineHeight();
        const h = Math.min(doc.heightOfString(t, { width: w }), lh * maxLines);
        doc.text(t, x, py(lineY) - h - 1.5, { width: w, height: h + 0.5, ellipsis: true });
      }
      doc.fillColor(BLACK);
    };

    /**
     * Value for fields that have several rules on the form. Printed on `primary`
     * if it fits on one line; otherwise flowed word-by-word across `rows`
     * (top to bottom), leftovers appended to the last row and shrunk to fit.
     */
    const valFlow = (text: string, primary: Row, rows: Row[], size = 9.5) => {
      const t = str(text);
      if (!t) return;
      const minFs = Math.max(6.5, size * 0.72);
      const [px1, px2] = primary;
      const fs1 = fitSize(t, ps(px2 - px1) - 4, size, true, minFs);
      doc.font('Helvetica-Bold').fontSize(fs1);
      if (doc.widthOfString(t) <= ps(px2 - px1) - 4) {
        val(t, px1, px2, primary[2], size, 1);
        return;
      }
      const words = t.split(/\s+/);
      let i = 0;
      rows.forEach(([x1, x2, y], r) => {
        if (i >= words.length) return;
        const maxW = ps(x2 - x1) - 4;
        doc.font('Helvetica-Bold').fontSize(size);
        let ln = '';
        while (i < words.length) {
          const cand = ln ? `${ln} ${words[i]}` : words[i];
          if (!ln || doc.widthOfString(cand) <= maxW) {
            ln = cand;
            i++;
          } else break;
        }
        if (r === rows.length - 1 && i < words.length) {
          ln = `${ln} ${words.slice(i).join(' ')}`;
          i = words.length;
        }
        const f = fitSize(ln, maxW, size, true, 5.5);
        doc.font('Helvetica-Bold').fontSize(f).fillColor(INK);
        doc.text(ln, px(x1) + 2, py(y) - f - 1.5, { lineBreak: false });
        doc.fillColor(BLACK);
      });
    };

    // ── Header ──────────────────────────────────────────────────────────────
    this.drawLogo(doc, px(110), py(28), ps(148), ps(150));

    plain('Ordre de Paiement', 340, 32, { size: 17, bold: true });

    // No. box
    doc.save().rect(px(848), py(42), ps(262), ps(54)).fill(GREEN).restore();
    plain('No.', 862, 50, { size: 11, bold: true });
    if (receipt_no) {
      const fs = fitSize(receipt_no, ps(150) - 4, 11, true, 6);
      plain(receipt_no, 950, 52, { size: fs, bold: true, color: INK });
    }

    plain('Payment Orders Form', 1135, 58, { size: 13, color: GREEN_TXT });

    plain('A', 835, 96, { size: 10 });
    plain('/ to', 872, 96, { size: 10, color: GREEN_TXT });
    solidLine(930, 1545, 120, BLACK, 0.8);

    bi('Veuillez effectuer cet Ordre de Paiement', '/  Please make this Payment Order', 422, 132, 9.4);
    solidLine(425, 1545, 186);

    // ── LEFT COLUMN ─────────────────────────────────────────────────────────
    bi('Monnaie', '/Currency', 105, 271, 8.2, false, 178);
    bi('Montant en chiffres', '/Amount in figures', 292, 271, 8.2, false, 345);

    doc.save().rect(px(188), py(298), ps(90), ps(46)).fill(TAN).restore();
    doc.save().rect(px(290), py(298), ps(350), ps(46)).fill(TAN).restore();
    boxVal(currency, 188, 312, 90);
    boxVal(amount_figures ? `#${amount_figures}#` : '', 290, 312, 350);

    bi('Montant en lettres', '/Amount in words', 100, 354, 8.2);
    [413, 462, 512, 568].forEach((y) => dashed(85, 620, y));

    // Amount in words: wrapped so every printed line sits on a dashed rule (max 4 lines)
    if (amount_letters) {
      const fs = 8.5;
      doc.font('Helvetica-Bold').fontSize(fs).fillColor(INK);
      const lineStep = ps(50);
      const lh = doc.currentLineHeight();
      const gap = Math.max(0, lineStep - lh);
      doc.text(amount_letters, px(105), py(413) - fs - 1.5, {
        width: ps(510),
        lineGap: gap,
        height: lineStep * 3 + lh + 1,
        ellipsis: true,
      });
      doc.fillColor(BLACK);
    }

    // Transfer charges
    plain('Les frais de transfert sont à charge du/', 80, 570, { size: 8.4 });
    plain('Transfer charges are payable by', 95, 595, { size: 8.4, color: GREEN_TXT });

    this.checkbox(doc, px(118), py(624), ps(17));
    bi('Bénéficiaire', '/Beneficiary', 143, 622, 8.4);
    this.checkbox(doc, px(118), py(655), ps(17));
    bi("Donneur d'ordre", '/Ordering Customer', 143, 654, 8.4);

    solidLine(80, 615, 690);

    // Important notice
    bi('Avis important', '/ Important Notice', 222, 702, 6.5, true);
    const fr = [
      'Le présent ordre ne pouvant être remis en paiement à un tiers, celui-ci sera',
      "retourné au Donneur en cas d'inexécution. La Banque se réserve le droit de ne",
      'pas exécuter un ordre portant des ratures, surcharges ou traces de gommage.',
    ];
    const en = [
      'This payment order cannot be given in payment to a third party, it will be',
      'returned to the Ordering Customer in the event of non-execution.',
      'The Bank reserves the right to not process a vague payment order.',
    ];
    fr.forEach((l, i) => plain(l, 78, 724 + i * 22, { size: 5.6 }));
    en.forEach((l, i) => plain(l, 100, 800 + i * 21, { size: 5.6, color: GREEN_TXT }));

    solidLine(80, 612, 868);
    bi('Autorisation de la Banque', '/Bank authorisation', 78, 876, 8.6, true);
    doc.save().rect(px(105), py(908), ps(505), ps(122)).fill(GREEN).restore();

    // ── RIGHT COLUMN ────────────────────────────────────────────────────────
    // Ordering customer
    bi("Nom du Donneur d'ordre", '/Ordering Customer Name', 672, 195, 8.4);
    dashed(1190, 1535, 225);
    dashed(672, 1535, 270);
    val(sender_name, 672, 1535, 270, 9.5);

    const endSenderAddr = bi('Adresse', '/Address', 672, 292, 8.4);
    dashed(825, 1150, 315);
    val(sender_address, Math.max(825, endSenderAddr + 8), 1150, 315, 8);
    const endTel = bi('Tél', '/Tel', 1168, 302, 8.4);
    dashed(1225, 1535, 318);
    val(sender_phone, Math.max(1225, endTel + 8), 1535, 318, 8.5);

    const endSenderAcc = bi('Numéro de compte', '/Account Number', 672, 342, 8.4);
    dashed(1005, 1535, 367);
    val(sender_account, Math.max(1005, endSenderAcc + 8), 1535, 367, 9);

    solidLine(672, 1545, 388);

    // Beneficiary
    const endBenName = bi('Nom du Bénéficiaire', '/Beneficiary Name', 670, 402, 8.4);
    dashed(1015, 1535, 430);
    dashed(660, 1520, 466);
    const benNameRow: Row = [Math.max(1015, endBenName + 8), 1535, 430];
    valFlow(beneficiary_name, benNameRow, [benNameRow, [660, 1520, 466]], 9.5);

    const endBenAddr = bi('Adresse', '/Address', 650, 497, 8.4);
    dashed(805, 1515, 524);
    val(beneficiary_address, Math.max(805, endBenAddr + 8), 1515, 524, 9);

    bi('Banque du Bénéficiaire', '/Beneficiary Bank', 650, 548, 8.4);
    dashed(1010, 1515, 575);
    dashed(650, 1515, 620);
    valFlow(beneficiary_bank, [650, 1515, 620], [[1010, 1515, 575], [650, 1515, 620]], 9.5);

    const endBenAcc = bi('Numéro de compte', '/Account Number', 648, 645, 8.4);
    dashed(985, 1515, 672);
    val(account_iban, Math.max(985, endBenAcc + 8), 1515, 672, 9);

    bi('Code IBAN', '/IBAN Code', 648, 692, 8.4);
    dashed(858, 1515, 722);
    const ibanLike = /^[A-Za-z]{2}\d{2}[A-Za-z0-9]{10,30}$/.test(account_iban.replace(/\s+/g, ''));
    if (ibanLike) val(account_iban, 858, 1515, 722, 9);

    bi('Code Swift', '/Swift Code', 648, 740, 8.4);
    dashed(858, 1515, 768);
    val(swift_bic, 858, 1515, 768, 9);

    solidLine(645, 1510, 775);

    bi(
      'Communication à transmettre au Bénéficiaire',
      '/Message to be transmitted to the Beneficiary',
      648,
      788,
      8.4,
    );
    dashed(645, 1510, 855);
    val(motif, 645, 1510, 855, 9.5);

    solidLine(645, 1510, 878);

    plain('Numéro de licence et indication des documents joints', 648, 882, { size: 8.4 });
    bi('Licence Number and indication of attached documents', '', 652, 903, 8.4);
    dashed(1130, 1510, 925);
    // No free space above this rule (label sits there) → single line, ellipsis if still too long
    val(license_no, 1130, 1510, 925, 9, 1);

    solidLine(645, 1545, 940);

    // Date & signature
    plain("Date et Signature(s) du Donneur", 648, 944, { size: 8.4 });
    plain("d'ordre (Cachet à firme éventuel)", 648, 969, { size: 8.4 });
    plain('Date and Ordering Customers Signature', 650, 996, { size: 8.4, color: GREEN_TXT });
    plain('(Signature and Stamp)', 650, 1020, { size: 8.4, color: GREEN_TXT });
    if (date) {
      const fs = fitSize(date, ps(1545 - 1130) - 4, 10, true, 6);
      plain(date, 1130, 945, { size: fs, bold: true, color: INK });
    }
  }

  /** Vector approximation of the Bancobu mark (green striped block + gold "B"). */
  private drawLogo(doc: PDFKit.PDFDocument, x: number, y: number, w: number, h: number): void {
    const blockH = h * 0.62;

    doc.save().rect(x, y, w, blockH).fill(GREEN).restore();
    // white stripes, as on the printed mark
    doc.save().fillColor('#ffffff');
    [0.2, 0.52, 0.84].forEach((p) => doc.rect(x, y + blockH * p, w, blockH * 0.08).fill());
    doc.restore();

    doc
      .font('Times-Bold')
      .fontSize(blockH * 0.95)
      .fillColor(GOLD)
      .text('B', x, y + blockH * 0.02, { width: w, align: 'center', lineBreak: false });

    doc
      .font('Times-Bold')
      .fontSize(h * 0.2)
      .fillColor('#444444')
      .text('Bancobu', x, y + blockH + h * 0.05, { width: w, align: 'center', lineBreak: false });
    doc
      .font('Times-Bold')
      .fontSize(h * 0.1)
      .fillColor(GREEN_TXT)
      .text('Bank', x + w * 0.55, y + blockH + h * 0.27, { lineBreak: false });
    doc.fillColor(BLACK);
  }
}