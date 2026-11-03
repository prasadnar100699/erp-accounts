// templates/bbci-slip.ts
//
// BBCI "ORDRE DE PAIEMENT EN MONNAIES ETRANGERES" – laid out to match the bank's
// blank A4 form. Coordinates are measured from the scanned form (design space
// 827 x 1170) and scaled to the A4 page width, so proportions stay faithful.
import { BaseSlip } from './base-slip';
import { SlipData } from '../interfaces/slip-data.interface';

const BLACK = '#000000';
const INK = '#0b2a6f'; // filled-in values
const DESIGN_W = 827;

export class BBCISlip extends BaseSlip {
  readonly bankCode = 'BBCI';
  readonly templateNo = 6;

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
    // The footer sits close to the page edge; stop PDFKit from adding a page.
    doc.page.margins.bottom = 0;

    const s = doc.page.width / DESIGN_W;
    const px = (v: number) => v * s;
    const py = (v: number) => v * s;
    const ps = (v: number) => v * s;

    const str = (v: unknown): string => (v == null ? '' : String(v).trim());

    // ── Field variables ─────────────────────────────────────────────────────
    // Every value printed on the slip is resolved here, once. Supply them from
    // SlipData (see BankSlipGeneratorService.buildSlipData); missing → ''.
    const receipt_no = str(data.receipt_no);                  // N° (top right)
    const currency = str(data.currency);                      // Monnaie
    const amount_figures = str(data.amount_figures);          // Montant
    const amount_letters = str(data.amount_letters);          // La somme de

    const sender_name = str(data.sender_name);                // Donneur d'ordre
    const sender_address = str(data.sender_address);          // Adresse (donneur)

    const beneficiary_name = str(data.beneficiary_name);      // Bénéficiaire
    const beneficiary_address = str(data.beneficiary_address);// Adresse (bénéficiaire)
    const beneficiary_bank = str(data.beneficiary_bank);      // Banque du bénéficiaire
    const account_iban = str(data.account_iban);              // Compte N°
    const swift_bic = str(data.swift_bic);                    // Transfert par SWIFT

    const motif = str(data.motif);                            // Communication
    const license_no = str(data.license_no);                  // appended to Communication
    const communication = [motif, license_no ? `LICENSE NO: ${license_no}` : '']
      .filter(Boolean)
      .join(' - ');

    // ── primitives ──────────────────────────────────────────────────────────
    const hline = (x1: number, x2: number, y: number, w = 0.9) => {
      doc.save().lineWidth(w).strokeColor(BLACK).moveTo(px(x1), py(y)).lineTo(px(x2), py(y)).stroke().restore();
    };
    const vline = (x: number, y1: number, y2: number, w = 0.9) => {
      doc.save().lineWidth(w).strokeColor(BLACK).moveTo(px(x), py(y1)).lineTo(px(x), py(y2)).stroke().restore();
    };
    const dots = (x1: number, x2: number, y: number) => {
      doc
        .save()
        .lineWidth(0.6)
        .strokeColor('#444444')
        .dash(0.7, { space: 1.7 })
        .moveTo(px(x1), py(y))
        .lineTo(px(x2), py(y))
        .stroke()
        .undash()
        .restore();
    };

    /** Printed label; (x, y) is the left edge / vertical centre in design px. */
    const label = (
      t: string,
      x: number,
      y: number,
      o: { size?: number; bold?: boolean; align?: 'left' | 'center' | 'right'; width?: number } = {},
    ) => {
      const fs = (o.size ?? 13.5) * s;
      doc
        .font(o.bold ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(fs)
        .fillColor(BLACK)
        .text(t, px(x), py(y) - fs * 0.5, {
          lineBreak: false,
          width: o.width !== undefined ? ps(o.width) : undefined,
          align: o.align ?? 'left',
        });
    };

    /** Same, but scaled so the text spans exactly `width` design px. */
    const labelFit = (t: string, x: number, y: number, width: number, bold = false) => {
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(10);
      const fs = (ps(width) / doc.widthOfString(t)) * 10;
      doc.fontSize(fs).fillColor(BLACK).text(t, px(x), py(y) - fs * 0.5, { lineBreak: false });
    };

    /**
     * Filled-in value flowed word-by-word over one or more dotted lines.
     * rows = [x1, x2, lineY] in design px. Each line shrinks to fit; whatever is
     * left over is appended to the last line so nothing is silently dropped.
     */
    const flow = (text: string, rows: Array<[number, number, number]>, size = 13) => {
      const t = str(text);
      if (!t) return;
      const fs = size * s;
      const words = t.split(/\s+/);
      let i = 0;
      rows.forEach(([x1, x2, y], r) => {
        if (i >= words.length) return;
        const maxW = ps(x2 - x1) - 4;
        doc.font('Helvetica-Bold').fontSize(fs);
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
        let f = fs;
        doc.fontSize(f);
        while (f > 5 && doc.widthOfString(ln) > maxW) {
          f -= 0.25;
          doc.fontSize(f);
        }
        doc.fillColor(INK).text(ln, px(x1) + 2, py(y) - f - 1.5, { lineBreak: false });
      });
    };
    const val = (text: string, x1: number, x2: number, y: number, size = 13) =>
      flow(text, [[x1, x2, y]], size);

    // ── Letterhead ──────────────────────────────────────────────────────────
    this.drawLogo(doc, px(137), py(94), ps(62), ps(26));

    labelFit("BANQUE BURUNDAISE POUR LE COMMERCE ET L 'INVESTISSEMENT", 207, 74, 513, true);
    label('S.M.', 722, 84, { size: 11, bold: true });
    hline(207, 720, 83, 1.1);
    labelFit('Capital BIF 17.645.000.000  B.P 2320 BUJUMBURA-BURUNDI  TLX 5012 BDI', 207, 101, 512);

    labelFit('ORDRE DE PAIEMENT EN MONNAIES ETRANGERES', 205, 139, 515, true);

    label('N°', 617, 181, { size: 19 });
    if (receipt_no) label(receipt_no, 648, 180, { size: 19, bold: true });

    // ── Frame ───────────────────────────────────────────────────────────────
    doc.save().lineWidth(1.1).strokeColor(BLACK).rect(px(102), py(196), ps(638), ps(909)).stroke().restore();
    vline(425, 196, 792);
    vline(425, 830, 1105);

    // ── Section 1 : donneur d'ordre | monnaie / montant ─────────────────────
    label("Donneur d 'ordre", 112, 218);
    dots(215, 420, 222);
    dots(110, 420, 248);
    label('Adresse', 112, 272);
    dots(165, 420, 276);
    dots(110, 420, 303);
    dots(110, 420, 328);
    val(sender_name, 215, 420, 222);
    flow(sender_address, [[165, 420, 276], [110, 420, 303], [110, 420, 328]]);

    vline(535, 196, 284);
    label('Monnaie', 425, 211, { width: 110, align: 'center' });
    label('Montant', 535, 211, { width: 205, align: 'center' });
    hline(425, 740, 224);
    hline(425, 740, 256);
    hline(425, 740, 284);
    if (currency) {
      label(currency, 425, 241, { size: 14, bold: true, width: 110, align: 'center' });
      doc.fillColor(BLACK);
    }
    if (amount_figures) {
      label(amount_figures, 535, 241, { size: 14, bold: true, width: 205, align: 'center' });
    }

    label('La somme de', 432, 300);
    dots(518, 738, 304);
    dots(432, 738, 329);
    flow(amount_letters, [[518, 738, 304], [432, 738, 329]]);

    hline(102, 740, 340);

    // ── Section 2 : bénéficiaire | paiement autorisé ────────────────────────
    label('Bénéficiaire', 112, 360);
    dots(188, 420, 364);
    label('Adresse', 112, 386);
    dots(165, 420, 390);
    dots(110, 420, 415);
    dots(110, 420, 441);
    val(beneficiary_name, 188, 420, 364);
    flow(beneficiary_address, [[165, 420, 390], [110, 420, 415], [110, 420, 441]]);

    label('Paiement autorisé par :', 436, 360);
    label('( ) D I.I.', 436, 391);
    dots(492, 735, 395);
    label('( ) Modèle A n°', 436, 420);
    dots(530, 735, 424);
    label('( ) Autres', 436, 447);
    dots(497, 735, 451);

    hline(102, 740, 466);

    // ── Section 3 : banque du bénéficiaire | modalité / contre paiement ─────
    label('Banque du bénéficiaire', 112, 490);
    dots(252, 420, 495);
    dots(110, 420, 521);
    flow(beneficiary_bank, [[252, 420, 495], [110, 420, 521]]);

    label('Compte N°', 108, 548);
    dots(178, 420, 553);
    val(account_iban, 178, 420, 553);

    label('Adresse', 108, 576);
    dots(165, 420, 581);
    dots(110, 420, 608);
    dots(110, 420, 637);
    dots(110, 420, 664);
    dots(110, 420, 692);

    label('Modalité de paiement :', 436, 487);
    dots(435, 730, 516);
    label(swift_bic ? '(X) Transfert par SWIFT' : '( ) Transfert par SWIFT', 436, 545);
    dots(582, 735, 549);
    val(swift_bic, 582, 735, 549);
    dots(435, 735, 577);
    hline(425, 740, 589);

    label('Contre paiement:', 436, 601);
    label('( ) en espèce', 436, 629);
    dots(522, 735, 633);
    label('( ) Chèque n°', 436, 658);
    dots(517, 735, 662);
    label('( ) débit du compte n°', 436, 688);
    dots(570, 735, 692);

    hline(102, 740, 702);

    // ── Communication | signature ───────────────────────────────────────────
    label('Communication', 108, 721);
    dots(205, 420, 725);
    dots(110, 420, 751);
    dots(110, 420, 779);
    flow(communication, [[205, 420, 725], [110, 420, 751], [110, 420, 779]]);

    label('Signature', 432, 746);
    dots(495, 738, 750);

    hline(102, 740, 792);

    // ── Réservé à la banque ─────────────────────────────────────────────────
    label('RESERVE A LA BANQUE', 102, 812, { size: 19, width: 638, align: 'center' });
    hline(102, 740, 830);

    label('Taux de change', 130, 842, { size: 14 });
    label('Montant /', 276, 842, { size: 14 });
    hline(102, 425, 856);
    hline(102, 425, 881);
    vline(263, 830, 1105);

    const fees: Array<[string, number]> = [
      ['Cions sur transfert', 900],
      ['Cions de charge', 928],
      ["Frais d 'émargement", 958],
      ['Frais de port', 987],
      ["Frais d 'envoi / Courrier", 1022],
      ['Frais du correspondant', 1052],
    ];
    fees.forEach(([t, y]) => {
      label(t, 108, y, { size: 14 });
      dots(270, 415, y + 8);
    });

    hline(102, 425, 1073);
    label('TOTAL', 102, 1089, { size: 16, width: 156, align: 'right' });

    label('Etabli par :', 432, 866, { size: 14 });
    dots(502, 735, 872);
    label('Vérifié par :', 432, 915, { size: 14 });
    dots(502, 735, 921);
    label('Préposés aux comptes :', 432, 992, { size: 14 });
    dots(582, 735, 998);
    label('Signature', 432, 1018, { size: 14 });

    // ── Footer ──────────────────────────────────────────────────────────────
    label('R.C. 28480 • Bujumbura-Burundi • Tél. 22 22 33 28 - 22 24 32 84 • Fax 22 22 33 39', 157, 1122, {
      size: 13.5,
      width: 513,
      align: 'center',
    });
  }

  /**
   * Vector approximation of the bbci mark: a flat X whose arms run well past a
   * double-outlined diamond, with an outlined ellipse and italic "bbci" at the centre.
   */
  private drawLogo(doc: PDFKit.PDFDocument, cx: number, cy: number, halfW: number, halfH: number): void {
    const diamond = (hw: number, hh: number) =>
      doc
        .moveTo(cx - hw, cy)
        .lineTo(cx, cy - hh)
        .lineTo(cx + hw, cy)
        .lineTo(cx, cy + hh)
        .closePath()
        .stroke();

    doc.save().lineWidth(1).strokeColor(BLACK);

    // flat X, arms extend beyond the diamond on both sides
    const armY = halfH * 1.0;
    doc.moveTo(cx - halfW, cy - armY).lineTo(cx + halfW, cy + armY).stroke();
    doc.moveTo(cx - halfW, cy + armY).lineTo(cx + halfW, cy - armY).stroke();

    // double-outlined diamond
    diamond(halfW * 0.66, halfH * 1.12);
    doc.lineWidth(0.6);
    diamond(halfW * 0.59, halfH * 0.97);
    doc.restore();

    // centre ellipse (white fill, black outline) carrying the lettering
    doc
      .save()
      .lineWidth(0.9)
      .strokeColor(BLACK)
      .ellipse(cx, cy, halfW * 0.4, halfH * 0.6)
      .fillAndStroke('#ffffff', BLACK)
      .restore();

    doc
      .font('Times-BoldItalic')
      .fontSize(halfH * 0.95)
      .fillColor(BLACK)
      .text('bbci', cx - halfW * 0.4, cy - halfH * 0.43, {
        width: halfW * 0.8,
        align: 'center',
        lineBreak: false,
      });
  }
}