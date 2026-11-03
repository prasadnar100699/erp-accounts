// templates/bcb-slip.ts
//
// BCB "DEMANDE DE TRANSFERT" – laid out to match the bank's blank OVP form
// (A4 portrait). Only PDFKit primitives are used, so this file does not depend
// on any BaseSlip helper.
import { BaseSlip } from './base-slip';
import { SlipData } from '../interfaces/slip-data.interface';

const NAVY = '#1f3b8a';
const BLACK = '#000000';
const LINE_W = 0.8;

/** Pre-printed values on the BCB form. Used only when SlipData has nothing. */
const SENDER_DEFAULTS = {
  name: 'Alchem Industries',
  addressLines: [
    'PROVINCE: Bujumbura Mairie',
    'COMMUNE:Mukaza',
    'COLLINE:N/A',
    'ZONE:Rohero',
    'QUARTIER/RUE/ AVENUE N° : 13, Rue de la Victoire',
  ],
  contact: 'Tel : +257 79 08 08 08\nEmail: brian.rasquinha@alchemburundi.com',
  transferAccount: '01100862846-48 [EURO]',
  commissionAccount: '00100062846-79 [BIF]',
};

interface FormRow {
  label: string;
  labelFont?: string;
  h: number;
  value?: string;
  valueFont?: string;
  /** Several stacked sub-rows in the value column (e.g. the address block). */
  sub?: string[];
}

type SlipDataWithCountry = SlipData & { beneficiary_country?: string | null };

export class BCBSlip extends BaseSlip {
  readonly bankCode = 'BCB';
  readonly templateNo = 1;

  draw(doc: PDFKit.PDFDocument, data: SlipData): void {
    const d = data as SlipDataWithCountry;
    const M = 52; // left/right margin, as on the printed form
    const W = doc.page.width - M * 2;
    const labelW = Math.round(W * 0.255);

    // The footer sits close to the page edge; stop PDFKit from adding a page.
    doc.page.margins.bottom = 0;

    // Everything printed is coerced to a string first, so null / numbers / Dates
    // coming from the caller can never make PDFKit throw.
    const str = (v: unknown): string => (v == null ? '' : String(v).trim());
    const up = (v: unknown): string => str(v).toUpperCase();

    // ── Letterhead ──────────────────────────────────────────────────────────
    this.drawLogo(doc, M + 43, 87);

    // Avoid PDFKit bug: underline:true + lineBreak:false → NaN
    doc
      .font('Times-Bold')
      .fontSize(13.5)
      .fillColor(BLACK)
      .text('DEMANDE DE TRANSFERT', 182, 84, { lineBreak: false });
    const titleW = doc.widthOfString('DEMANDE DE TRANSFERT');
    doc
      .moveTo(182, 84 + 13.5 + 1)
      .lineTo(182 + titleW, 84 + 13.5 + 1)
      .lineWidth(LINE_W)
      .strokeColor(BLACK)
      .stroke();

    doc
      .font('Times-Bold')
      .fontSize(9.5)
      .text("Je prie la Banque de Crédit de Bujumbura d'effectuer le transfert suivant :", M, 118, {
        lineBreak: false,
      });

    // ── Bénéficiaire ────────────────────────────────────────────────────────
    const beneficiaryRows: FormRow[] = [
      { label: 'INTITULE DE COMPTE', h: 27, value: up(d.beneficiary_name) },
      { label: 'ADRESSE', h: 27, value: up(d.beneficiary_address) },
      { label: 'PAYS DE RESIDENCE', h: 27, value: up(d.beneficiary_country) },
      { label: 'BANQUE', h: 27, value: up(d.beneficiary_bank) },
      { label: 'CODE SWIFT/BIC', h: 27, value: up(d.swift_bic) },
      { label: 'COMPTE / IBAN', h: 27, value: up(d.account_iban) },
      { label: 'MONTANT (En\nLettres)', h: 27, value: up(d.amount_letters) },
      { label: 'MONTANT (En\nChiffres)', h: 27, value: up(d.amount_figures) },
    ];
    const afterBeneficiary = this.drawTable(
      doc,
      M,
      131,
      W,
      labelW,
      ['BENEFICIAIRE', '(Ecrire en MAJUSCULES)'],
      beneficiaryRows.map((r) => ({ ...r, valueFont: 'Times-Bold' })),
    );

    // ── Donneur d'ordre ─────────────────────────────────────────────────────
    const addrRaw = str(d.sender_address)
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    const addr = addrRaw.length >= 2 ? addrRaw : SENDER_DEFAULTS.addressLines;
    const addrRows = [...addr.slice(0, 5)];
    if (addr.length > 5) addrRows[4] = addr.slice(4).join(', ');
    while (addrRows.length < 5) addrRows.push('');

    // sender_phone / sender_email may already carry a "Tel:" / "Email:" prefix.
    const phone = str(d.sender_phone).replace(/^tel\s*:?\s*/i, '');
    const email = str(d.sender_email).replace(/^e-?mail\s*:?\s*/i, '');
    const contact =
      phone || email ? `Tel : ${phone}\nEmail: ${email}` : SENDER_DEFAULTS.contact;

    const motif = [up(d.motif), str(d.license_no) ? `LICENSE NO: ${up(d.license_no)}` : '']
      .filter(Boolean)
      .join(' - ');

    const senderRows: FormRow[] = [
      { label: 'INTITULE DE COMPTE', h: 20, value: str(d.sender_name) || SENDER_DEFAULTS.name },
      { label: 'ADRESSE COMPLETE', h: 85, sub: addrRows },
      { label: 'TELEPHONE ET E-MAIL', h: 28, value: contact },
      {
        label: 'COMPTE A DEBITER\nPOUR LE TRANSFERT',
        h: 28,
        value: str(d.sender_account) || SENDER_DEFAULTS.transferAccount,
      },
      {
        label: 'COMPTE A DEBITER\nPOUR COMMISSIONS',
        h: 28,
        value: str(d.bif_account) || SENDER_DEFAULTS.commissionAccount,
      },
      { label: 'MOTIF PRECIS DU\nTRANSFERT', h: 31, value: motif },
      { label: 'DATE', h: 22, value: str(d.date) },
      { label: 'SIGNATURE', labelFont: 'Helvetica-Bold', h: 23, value: '' },
    ];
    const afterSender = this.drawTable(
      doc,
      M,
      afterBeneficiary + 15,
      W,
      labelW,
      ["DONNEUR D'ORDRE", '(Ecrire en MAJUSCULES)'],
      senderRows,
    );

    // ── Notes + bank-use block ──────────────────────────────────────────────
    let y = afterSender + 8;
    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor(BLACK)
      .text('N.B: * Cachet obligatoire pour les personnes morales', M, y, { lineBreak: false });
    y += 13;
    doc.text('* Prière fournir les pièces justificatives conformes', M + 10, y, { lineBreak: false });
    y += 20;

    doc
      .font('Times-Bold')
      .fontSize(9.5)
      .text('RESERVES AUX INDICATIONS DE LA BANQUE', M, y, {
        width: W,
        align: 'center',
        lineBreak: false,
      });
    y += 11;
    doc.lineWidth(LINE_W).strokeColor(BLACK).moveTo(M, y).lineTo(M + W, y).stroke();
    y += 3;

    // Avoid PDFKit bug: underline:true + lineBreak:false → NaN
    doc.font('Times-Bold').fontSize(9.5).text("GRILLE D'ENTREE", M, y, { lineBreak: false });
    const grilleW = doc.widthOfString("GRILLE D'ENTREE");
    doc
      .moveTo(M, y + 9.5 + 1)
      .lineTo(M + grilleW, y + 9.5 + 1)
      .lineWidth(LINE_W)
      .strokeColor(BLACK)
      .stroke();

    doc.font('Times-Bold').fontSize(9.5).text('POSITIONNEMENT', 182, y, { lineBreak: false });
    const posW = doc.widthOfString('POSITIONNEMENT');
    doc
      .moveTo(182, y + 9.5 + 1)
      .lineTo(182 + posW, y + 9.5 + 1)
      .lineWidth(LINE_W)
      .strokeColor(BLACK)
      .stroke();

    // ── Footer ──────────────────────────────────────────────────────────────
    doc
      .font('Times-Bold')
      .fontSize(5.8)
      .text(
        'Siège social : Bd. Patrice Emery LUMUMBA · B.P. 300 - Bujumbura - BURUNDI · Tél. : (257) 22 20 11 11 · Fax : (257) 22 20 11 15 · Capital : 15.500.000.000 BIF',
        M,
        y + 17,
        { width: W, align: 'center', lineBreak: false },
      );
    doc.text(
      'Site web : www.bcb.bi · e-mail: info@bcb.bi · SWIFT: BCRBBIBI · R.C. : 15560 · NIF : 4000004509',
      M,
      y + 29,
      { width: W, align: 'center', lineBreak: false },
    );
    this.drawNetworkMark(doc, doc.page.width / 2, y + 42);
  }

  // ── Table with a spanning title row, label column and value column ─────────
  private drawTable(
    doc: PDFKit.PDFDocument,
    x: number,
    y: number,
    w: number,
    labelW: number,
    titleLines: [string, string],
    rows: FormRow[],
  ): number {
    const headerH = 28;
    const total = headerH + rows.reduce((s, r) => s + r.h, 0);

    doc.lineWidth(LINE_W).strokeColor(BLACK);
    doc.rect(x, y, w, total).stroke();

    doc.font('Times-Bold').fontSize(10.5).fillColor(BLACK);
    doc.text(titleLines[0], x, y + 4, { width: w, align: 'center', lineBreak: false });
    doc.text(titleLines[1], x, y + 15, { width: w, align: 'center', lineBreak: false });

    let cy = y + headerH;
    doc.moveTo(x, cy).lineTo(x + w, cy).stroke();

    rows.forEach((row, i) => {
      if (i > 0) doc.moveTo(x, cy).lineTo(x + w, cy).stroke();

      this.fitText(doc, row.label, x, cy, labelW, row.h, {
        font: row.labelFont ?? 'Times-Bold',
        size: 9.5,
      });

      if (row.sub) {
        const subH = row.h / row.sub.length;
        row.sub.forEach((line, j) => {
          const sy = cy + j * subH;
          if (j > 0) doc.moveTo(x + labelW, sy).lineTo(x + w, sy).stroke();
          this.fitText(doc, line, x + labelW, sy, w - labelW, subH, {
            font: 'Times-Roman',
            size: 10,
          });
        });
      } else if (row.value) {
        this.fitText(doc, row.value, x + labelW, cy, w - labelW, row.h, {
          font: row.valueFont ?? 'Times-Roman',
          size: 10,
        });
      }
      cy += row.h;
    });

    // vertical divider between label and value columns
    doc
      .moveTo(x + labelW, y + headerH)
      .lineTo(x + labelW, y + total)
      .stroke();

    return y + total;
  }

  /** Draws text vertically centred in a cell, shrinking the font to fit. */
  private fitText(
    doc: PDFKit.PDFDocument,
    text: string,
    x: number,
    y: number,
    w: number,
    h: number,
    opts: { font: string; size: number; min?: number },
  ): void {
    if (!text || !Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
      return;
    }
    const pad = 6;
    const tw = w - pad * 2;
    if (tw <= 0) return;

    const min = opts.min ?? 6;

    doc.font(opts.font);
    let size = opts.size;
    while (size > min) {
      doc.fontSize(size);
      if (doc.heightOfString(text, { width: tw }) <= h - 3) break;
      size -= 0.5;
    }
    doc.fontSize(size).fillColor(BLACK);
    const th = doc.heightOfString(text, { width: tw });
    doc.text(text, x + pad, y + Math.max(1.5, (h - th) / 2), {
      width: tw,
      height: h - 2,
      ellipsis: true,
    });
  }

  // ── Vector approximation of the BCB badge (no image asset required) ────────
  private drawLogo(doc: PDFKit.PDFDocument, cx: number, cy: number): void {
    doc.save();
    doc.ellipse(cx, cy, 38, 21).fill(NAVY);
    doc.lineWidth(1).strokeColor('#ffffff').ellipse(cx, cy, 34, 17.5).stroke();
    doc.restore();

    doc
      .font('Times-Bold')
      .fontSize(24)
      .fillColor('#ffffff')
      .text('BCB', cx - 38, cy - 10, { width: 76, align: 'center', lineBreak: false });

    doc
      .font('Times-Italic')
      .fontSize(6)
      .fillColor(NAVY)
      .text('BANQUE DE CRÉDIT', cx - 45, cy - 31, { width: 90, align: 'center', lineBreak: false });
    doc.text('DE BUJUMBURA S.M.', cx - 45, cy + 24, { width: 90, align: 'center', lineBreak: false });
    doc.fillColor(BLACK);
  }

  /** "BCB  membre du réseau  BANK OF AFRICA" strip at the foot of the form. */
  private drawNetworkMark(doc: PDFKit.PDFDocument, cx: number, y: number): void {
    const parts: Array<{ t: string; font: string; size: number; color: string }> = [
      { t: 'BCB', font: 'Times-Bold', size: 19, color: NAVY },
      { t: '  membre du réseau  ', font: 'Times-Bold', size: 7, color: BLACK },
      { t: 'BANK OF AFRICA', font: 'Helvetica-Bold', size: 9, color: NAVY },
    ];
    const widths = parts.map((p) => doc.font(p.font).fontSize(p.size).widthOfString(p.t));
    let px = cx - widths.reduce((a, b) => a + b, 0) / 2;
    parts.forEach((p, i) => {
      doc.font(p.font).fontSize(p.size).fillColor(p.color);
      doc.text(p.t, px, y + (p.size > 10 ? 0 : 8), { lineBreak: false });
      px += widths[i];
    });
    doc.fillColor(BLACK);
  }
}