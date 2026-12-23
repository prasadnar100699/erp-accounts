// templates/dtb-slip.ts
//
// DTB (Diamond Trust Bank) "ORDRE DE PAIEMENT" – laid out to match the bank's
// printed form. Coordinates are measured from the scanned form (design space
// ~1340 x 910) and scaled to the A4 page width, so proportions stay faithful.
import { BaseSlip } from './base-slip';
import { SlipData } from '../interfaces/slip-data.interface';

const BLACK = '#000000';
const INK = '#0b2a6f'; // filled-in values

// Frame of the form in the scan (design px)
const L = 66;
const R = 1404;
const T = 90;
const B = 1000;

export class DTBSlip extends BaseSlip {
  readonly bankCode = 'DTB';
  readonly templateNo = 5;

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
    // The form is wide and short; stop PDFKit from ever adding a page.
    doc.page.margins.bottom = 0;

    const M = this.pageMargin;
    const s = (doc.page.width - M * 2) / (R - L);
    const px = (v: number) => M + (v - L) * s;
    // Vertical positions are stretched slightly (rows on the scan are very tight for
    // typed values); fonts and widths still follow the horizontal scale.
    const sy = s * 1.4;
    const py = (v: number) => M + (v - T) * sy;
    const ps = (v: number) => v * s;
    const psy = (v: number) => v * sy;

    const str = (v: unknown): string => (v == null ? '' : String(v).trim());

    // ── Field variables ─────────────────────────────────────────────────────
    // Every value printed on the slip is resolved here, once. Supply them from
    // SlipData (see BankSlipGeneratorService.buildSlipData); missing → ''.
    const date = str(data.date);                              // Date (header)
    const currency = str(data.currency);                      // Devise
    const amount_figures = str(data.amount_figures);          // Montant en chiffres
    const amount_letters = str(data.amount_letters);          // Montant en lettres

    const sender_name = str(data.sender_name);                // Donneur d'ordre – Nom
    const sender_address = str(data.sender_address);          // Donneur d'ordre – Adresse
    const sender_phone = str(data.sender_phone);              // Donneur d'ordre – N° de téléphone

    const beneficiary_name = str(data.beneficiary_name);      // Bénéficiaire – Nom
    const beneficiary_address = str(data.beneficiary_address);// Bénéficiaire – Adresse
    const beneficiary_bank = str(data.beneficiary_bank);      // Banque Bénéficiaire
    const swift_bic = str(data.swift_bic);                    // Code Swift
    const account_iban = str(data.account_iban);              // N° de Compte du Bénéficiaire / IBAN

    const motif = str(data.motif);                            // Message au Bénéficiaire
    const license_no = str(data.license_no);                  // appended to the message
    const message = [motif, license_no ? `LICENSE NO: ${license_no}` : ''].filter(Boolean).join(' - ');

    const sender_account = str(data.sender_account);          // Compte à débiter – transfert
    const bif_account = str(data.bif_account);                // Compte à débiter – frais

    // Ticked when the data says so (SWIFT present → foreign transfer)
    const isForeignTransfer = Boolean(swift_bic);
    const ibanLike = /^[A-Za-z]{2}\d{2}[A-Za-z0-9]{10,30}$/.test(account_iban.replace(/\s+/g, ''));

    // ── primitives ──────────────────────────────────────────────────────────
    const hline = (x1: number, x2: number, y: number, w = 0.9) => {
      doc.save().lineWidth(w).strokeColor(BLACK).moveTo(px(x1), py(y)).lineTo(px(x2), py(y)).stroke().restore();
    };
    const vline = (x: number, y1: number, y2: number, w = 0.9) => {
      doc.save().lineWidth(w).strokeColor(BLACK).moveTo(px(x), py(y1)).lineTo(px(x), py(y2)).stroke().restore();
    };
    const rect = (x: number, y: number, w: number, h: number, lw = 0.9) => {
      doc.save().lineWidth(lw).strokeColor(BLACK).rect(px(x), py(y), ps(w), psy(h)).stroke().restore();
    };
    const tickBox = (x: number, y: number, size: number, ticked: boolean) => {
      const X = px(x);
      const Y = py(y);
      const S = ps(size);
      doc.save().lineWidth(0.9).strokeColor(BLACK).rect(X, Y, S, S).stroke().restore();
      if (!ticked) return;
      doc
        .save()
        .lineWidth(1.1)
        .strokeColor(INK)
        .moveTo(X + S * 0.2, Y + S * 0.2)
        .lineTo(X + S * 0.8, Y + S * 0.8)
        .moveTo(X + S * 0.8, Y + S * 0.2)
        .lineTo(X + S * 0.2, Y + S * 0.8)
        .stroke()
        .restore();
    };

    /** Printed label; (x, y) = left edge / vertical centre in design px. Returns right edge. */
    const label = (
      t: string,
      x: number,
      y: number,
      o: { size?: number; bold?: boolean; align?: 'left' | 'center' | 'right'; width?: number } = {},
    ): number => {
      const fs = (o.size ?? 19.5) * s;
      doc.font(o.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(fs).fillColor(BLACK);
      doc.text(t, px(x), py(y) - fs * 0.5, {
        lineBreak: false,
        width: o.width !== undefined ? ps(o.width) : undefined,
        align: o.align ?? 'left',
      });
      return x + doc.widthOfString(t) / s;
    };

    /** Scaled so the text spans exactly `width` design px. */
    const labelFit = (t: string, x: number, y: number, width: number, bold = false) => {
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(10);
      const fs = (ps(width) / doc.widthOfString(t)) * 10;
      doc.fontSize(fs).fillColor(BLACK).text(t, px(x), py(y) - fs * 0.5, { lineBreak: false });
    };

    /**
     * Filled-in value flowed word-by-word over one or more underlines.
     * rows = [x1, x2, lineY] in design px. Each line shrinks to fit; whatever is
     * left over is appended to the last line so nothing is silently dropped.
     */
    const flow = (text: string, rows: Array<[number, number, number]>, size = 19) => {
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
        doc.fillColor(INK).text(ln, px(x1) + 2, py(y) - f - 1.2, { lineBreak: false });
      });
    };
    /** Single value after a label: starts at the underline start or just past the label. */
    const val = (text: string, labelEnd: number, lineX1: number, x2: number, y: number, size = 19) =>
      flow(text, [[Math.max(lineX1, labelEnd + 6), x2, y]], size);

    /** Value centred inside a box. */
    const boxVal = (text: string, x: number, y: number, w: number, h: number, size = 20) => {
      if (!text) return;
      let f = size * s;
      doc.font('Helvetica-Bold').fontSize(f);
      while (f > 5 && doc.widthOfString(text) > ps(w) - 6) {
        f -= 0.25;
        doc.fontSize(f);
      }
      doc.fillColor(INK).text(text, px(x), py(y + h / 2) - f * 0.5, {
        lineBreak: false,
        width: ps(w),
        align: 'center',
      });
    };

    // ── Frame ───────────────────────────────────────────────────────────────
    doc.save().lineWidth(1.3).strokeColor(BLACK).rect(px(L), py(T), ps(R - L), psy(B - T)).stroke().restore();

    // ── Header ──────────────────────────────────────────────────────────────
    labelFit('DTB', 92, 130, 150, true);
    vline(258, 100, 160, 1.1);
    label('DIAMOND', 272, 108, { size: 22, bold: true });
    label('TRUST', 272, 130, { size: 22, bold: true });
    label('BANK', 272, 152, { size: 22, bold: true });

    label('ORDRE DE PAIEMENT', 480, 130, { size: 24, bold: true });
    label('Agence', 835, 130, { size: 22, bold: true });
    hline(L, R, 170, 1.2);

    // ── Transfer type ───────────────────────────────────────────────────────
    tickBox(90, 180, 34, false);
    label('Transfert Local', 140, 197, { size: 22 });
    tickBox(300, 180, 34, isForeignTransfer);
    label('Transfert Extérieur', 346, 197, { size: 22 });
    tickBox(551, 180, 34, false);
    label('Chèque certifié', 597, 197, { size: 22 });
    const endDate = label('Date', 898, 197, { size: 21 });
    if (date) flow(date, [[endDate + 8, 1400, 208]], 20);
    hline(L, R, 222, 1.2);

    // ── Amount block ────────────────────────────────────────────────────────
    label('Devise', 90, 232);
    rect(90, 244, 140, 32);
    boxVal(currency, 90, 244, 140, 32);

    label('Montant en chiffres', 378, 232);
    rect(374, 244, 372, 32);
    boxVal(amount_figures, 374, 244, 372, 32);

    const endLettres = label('Montant en lettres', 90, 293);
    flow(amount_letters, [[Math.max(268, endLettres + 6), 900, 306], [90, 900, 326]]);
    hline(268, 900, 306);
    hline(L, 912, 327);

    // ── Donneur d'ordre ─────────────────────────────────────────────────────
    label("Donneur d'ordre", 88, 338);
    const eSN = label('Nom', 88, 352);
    hline(148, 900, 370);
    val(sender_name, eSN, 148, 900, 370);
    const eSA = label('Adresse', 88, 378);
    hline(170, 900, 389);
    val(sender_address, eSA, 170, 900, 389);
    const eSP = label('N° de téléphone', 88, 401);
    hline(243, 900, 414);
    val(sender_phone, eSP, 243, 900, 414);
    hline(L, 912, 428);

    // ── Bénéficiaire ────────────────────────────────────────────────────────
    label('Bénéficiaire', 86, 440);
    const eBN = label('Nom', 86, 457);
    hline(140, 900, 472);
    val(beneficiary_name, eBN, 140, 900, 472);
    const eBA = label('Adresse', 86, 482);
    hline(168, 900, 495);
    val(beneficiary_address, eBA, 168, 900, 495);
    label('N° de téléphone', 86, 507);
    hline(235, 900, 517);
    hline(L, 912, 532);

    // ── Bank / account rows ─────────────────────────────────────────────────
    const eBB = label('Banque Bénéficiaire', 80, 546);
    hline(308, 895, 556);
    val(beneficiary_bank, eBB, 308, 895, 556);
    hline(L, 912, 560);

    const eSw = label('Code Swift', 80, 574);
    hline(185, 895, 583);
    val(swift_bic, eSw, 185, 895, 583);
    hline(L, 912, 590);

    const eAc = label('Numéro de Compte du Bénéficiaire', 80, 604);
    hline(408, 895, 614);
    val(account_iban, eAc, 408, 895, 614);
    hline(L, 912, 620);

    const eMs = label('Message au Bénéficiaire', 78, 634);
    hline(310, 893, 644);
    val(message, eMs, 310, 893, 644);
    hline(L, 912, 653);

    label('Nom et Adresse de la Banque Intermédiaire avec Code Swift', 78, 672);
    hline(656, 890, 682);
    hline(L, 912, 687);

    const eIb = label('Code IBAN', 80, 702);
    hline(195, 885, 712);
    if (ibanLike) val(account_iban, eIb, 195, 885, 712);
    hline(L, 912, 718);

    label('Tous les frais de la Banque correspondante sont à charge du', 78, 741);
    tickBox(76, 753, 25, false);
    label("Donneur d'ordre", 110, 770);
    tickBox(477, 761, 25, false);
    label('Bénéficiaire', 508, 774);

    // vertical divider between the form body and the "réservé à la bank" panel
    vline(912, 222, 795);

    // ── Réservé à la bank ───────────────────────────────────────────────────
    hline(912, R, 231, 1.2);
    label('RÉSERVÉ A LA BANK', 912, 270, { size: 24, width: R - 912, align: 'center' });
    hline(912, R, 308, 1.2);

    const reserved = ['Référence N°', 'Montant', 'Taux de change', 'Contre valeur en BIF', 'Commission', 'Autres frais', 'Total'];
    const rowTop = 308;
    const rowH = (543 - 308) / reserved.length;
    reserved.forEach((t, i) => {
      label(t, 917, rowTop + rowH * i + rowH / 2, { size: 21 });
      hline(912, R, rowTop + rowH * (i + 1), 1.0);
    });
    vline(1152, 308, 543);
    hline(912, R, 545, 1.2);

    rect(915, 582, 460, 175, 1.2);
    hline(915, 1375, 657, 1.2);
    vline(1147, 582, 757, 1.2);
    label('Initié par', 942, 619, { size: 22 });
    label('Autorisé par', 937, 730, { size: 22 });

    // ── Debit accounts ──────────────────────────────────────────────────────
    hline(L, R, 795, 1.2);
    vline(826, 795, 935);

    tickBox(76, 813, 26, Boolean(sender_account));
    const eDt = label('Numéro de compte à Débiter pour le transfert', 110, 835);
    hline(542, 757, 848);
    val(sender_account, eDt, 542, 757, 848);

    tickBox(76, 876, 26, Boolean(bif_account));
    const eDf = label('Numéro de compte à Débiter pour les frais', 108, 893);
    hline(517, 760, 902);
    val(bif_account, eDf, 517, 760, 902);

    // Disclaimer
    const disclaimer = [
      'Veuillez exécuter les instructions ci-dessus à mes / nos risque(s).',
      'Nous nous engageons à indemniser la banque et ses agents pour toutes',
      'les conséquences résultant des irrégularités, retards, erreurs, omissions,',
      'ou mauvaise interprétation éventuelles, y compris les coûts subis suite à',
      "l'identification incorrecte du / des bénéficiaire(s) par nos agents",
      "ou si, le cas échéant, la Banque décide de surseoir à l'exécution de nos",
      "instructions en attendant la confirmation formelle de l'identité du /",
      'des bénéficiaire(s)',
    ];
    disclaimer.forEach((t, i) => label(t, 840, 812 + i * 16, { size: 14.3 }));

    hline(L, R, 935, 1.2);

    // ── Signature ───────────────────────────────────────────────────────────
    label("Signature du Donneur d'ordre", 70, 960);
    hline(357, 752, 970);
  }
}