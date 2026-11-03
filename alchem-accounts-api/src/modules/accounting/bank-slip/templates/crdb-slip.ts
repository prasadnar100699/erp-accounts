// templates/crdb-slip.ts
//
// CRDB BANK BURUNDI SA
// "IFISHE YO GUSABA KURUNGIKA AMAFARANGARA MUMAHANGA"
// FORMULAIRE DE DEMANDE DE TRANSFERT D’ARGENT INTERNATIONAL
// INTERNATIONAL FUND TRANSFER REQUEST FORM
//
// Laid out to match the bank’s official multi-language form.
// Uses the standard 36 pt printable margin (same as PdfService / BaseSlip).
import { BaseSlip } from './base-slip';
import { SlipData } from '../interfaces/slip-data.interface';
import type { PdfDoc } from '../interfaces/pdf-doc.type';

const BLACK = '#000000';
const INK = '#0b2a6f';       // filled-in values
const LIGHT = '#F7F7F7';
const LINE = 0.7;

export class CRDBSlip extends BaseSlip {
  readonly bankCode = 'CRDB';
  readonly templateNo = 3;

  getEmptyData(): SlipData {
    return {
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
      currency: '',
      amount_figures: '',
      amount_letters: '',
      motif: '',
      date: '',
      bif_account: '',
      license_no: '',
      invoice_number: '',
      receipt_no: '',
    };
  }

  draw(doc: PdfDoc, data: SlipData): void {
    doc.page.margins.bottom = 0;

    const M = this.pageMargin; // 36 pt
    const pageW = doc.page.width;
    const contentW = pageW - M * 2;
    let y = M;

    const str = (v: unknown) => (v == null ? '' : String(v).trim());

    // ── Field values ────────────────────────────────────────────────────────
    const senderName = str(data.sender_name);
    const senderAddress = str(data.sender_address);
    const senderPhone = str(data.sender_phone);
    const senderEmail = str(data.sender_email);
    const senderAccount = str(data.sender_account);

    const beneficiaryName = str(data.beneficiary_name);
    const beneficiaryAddress = str(data.beneficiary_address);
    const beneficiaryBank = str(data.beneficiary_bank);
    const accountIban = str(data.account_iban);
    const swiftBic = str(data.swift_bic);

    const currency = str(data.currency);
    const amountFigures = str(data.amount_figures);
    const amountLetters = str(data.amount_letters);
    const motif = str(data.motif);
    const date = str(data.date);

    // ── Drawing helpers ─────────────────────────────────────────────────────
    const hline = (x1: number, x2: number, yy: number, w = LINE) => {
      doc.save().lineWidth(w).strokeColor(BLACK).moveTo(x1, yy).lineTo(x2, yy).stroke().restore();
    };
    const vline = (x: number, y1: number, y2: number, w = LINE) => {
      doc.save().lineWidth(w).strokeColor(BLACK).moveTo(x, y1).lineTo(x, y2).stroke().restore();
    };
    const rect = (x: number, yy: number, w: number, h: number, lw = LINE) => {
      doc.save().lineWidth(lw).strokeColor(BLACK).rect(x, yy, w, h).stroke().restore();
    };
    const fillRect = (x: number, yy: number, w: number, h: number, color: string) => {
      doc.save().rect(x, yy, w, h).fill(color).restore();
    };
    const label = (
      text: string,
      x: number,
      yy: number,
      opts: {
        size?: number;
        bold?: boolean;
        italic?: boolean;
        color?: string;
        width?: number;
        align?: 'left' | 'center' | 'right';
      } = {},
    ) => {
      const font = opts.bold
        ? opts.italic
          ? 'Helvetica-BoldOblique'
          : 'Helvetica-Bold'
        : opts.italic
          ? 'Helvetica-Oblique'
          : 'Helvetica';
      doc
        .font(font)
        .fontSize(opts.size ?? 7)
        .fillColor(opts.color ?? BLACK)
        .text(text, x, yy, {
          lineBreak: false,
          width: opts.width,
          align: opts.align ?? 'left',
        });
    };
    const value = (
      text: string,
      x: number,
      yy: number,
      opts: { size?: number; width?: number; align?: 'left' | 'center' | 'right' } = {},
    ) => {
      if (!text) return;
      doc
        .font('Helvetica-Bold')
        .fontSize(opts.size ?? 8)
        .fillColor(INK)
        .text(text, x, yy, {
          lineBreak: false,
          width: opts.width,
          align: opts.align ?? 'left',
        });
      doc.fillColor(BLACK);
    };
    const fitValue = (
      text: string,
      x: number,
      yy: number,
      maxW: number,
      maxH: number,
      size = 8,
    ) => {
      if (!text) return;
      let fs = size;
      doc.font('Helvetica-Bold').fontSize(fs);
      while (fs > 5.5 && doc.heightOfString(text, { width: maxW - 4 }) > maxH - 3) {
        fs -= 0.4;
        doc.fontSize(fs);
      }
      const th = doc.heightOfString(text, { width: maxW - 4 });
      doc
        .fillColor(INK)
        .text(text, x + 2, yy + Math.max(1, (maxH - th) / 2), {
          width: maxW - 4,
          height: maxH - 2,
          ellipsis: true,
        });
      doc.fillColor(BLACK);
    };

    // ── 1. HEADER ───────────────────────────────────────────────────────────
    label('CRDB BANK BURUNDI SA', M, y, {
      size: 11,
      bold: true,
      width: contentW,
      align: 'center',
    });
    y += 14;

    // Time stamp / Processed stamp placeholders
    label('Time stamp', M, y, { size: 7, italic: true });
    label('Processed stamp', M + contentW - 80, y, { size: 7, italic: true });
    y += 12;

    // Trilingual title
    label('IFISHE YO GUSABA KURUNGIKA AMAFARANGARA MUMAHANGA', M, y, {
      size: 8,
      bold: true,
      width: contentW,
      align: 'center',
    });
    y += 11;
    label("FORMULAIRE DE DEMANDE DE TRANSFERT D'ARGENT INTERNATIONAL", M, y, {
      size: 8,
      bold: true,
      italic: true,
      width: contentW,
      align: 'center',
    });
    y += 11;
    label('INTERNATIONAL FUND TRANSFER REQUEST FORM', M, y, {
      size: 8,
      bold: true,
      width: contentW,
      align: 'center',
    });
    y += 12;

    // Instruction line
    label(
      '(Yuzuzwa igashigwako igikumun’umunywanyi / Rempli & signé par le client / To be filled and signed by the customer)',
      M,
      y,
      { size: 6, italic: true, width: contentW, align: 'center' },
    );
    y += 14;

    // ── 2. APPLICANT  |  PAYEE  (two-column block) ──────────────────────────
    const half = contentW / 2;
    const leftX = M;
    const rightX = M + half;
    const colH = 118;

    rect(leftX, y, half, colH);
    rect(rightX, y, half, colH);
    vline(rightX, y, y + colH);

    // Left header
    fillRect(leftX, y, half, 14, LIGHT);
    label("Ibiranga uwurungitse / Détails du donneur d'ordre / Applicant's details", leftX + 3, y + 3, {
      size: 6.5,
      bold: true,
      width: half - 6,
    });

    // Right header
    fillRect(rightX, y, half, 14, LIGHT);
    label('Ibiranga uwakira / Détails du Bénéficiaire / Payee’s details', rightX + 3, y + 3, {
      size: 6.5,
      bold: true,
      width: half - 6,
    });

    // Left fields
    let ly = y + 18;
    const leftFields = [
      { lbl: 'Amazina / Nom / Name', val: senderName },
      { lbl: 'Adresse / Address', val: senderAddress },
      { lbl: 'Telephone (s)', val: senderPhone },
      { lbl: 'Email', val: senderEmail },
      { lbl: 'Igisagara / Ville / City', val: 'BUJUMBURA' },
      { lbl: 'Igihugu / Country', val: 'Burundi' },
    ];
    leftFields.forEach((f) => {
      label(f.lbl, leftX + 4, ly, { size: 6 });
      value(f.val, leftX + 4, ly + 8, { size: 7.5, width: half - 10 });
      ly += 16;
    });

    // Right fields
    let ry = y + 18;
    const rightFields = [
      { lbl: 'Amazina / Nom / Name', val: beneficiaryName },
      { lbl: 'Adresse / Address', val: beneficiaryAddress },
      { lbl: 'Igisagara / Ville / City', val: '' },
      { lbl: 'Igihugu / Pays / Country', val: '' },
    ];
    rightFields.forEach((f) => {
      label(f.lbl, rightX + 4, ry, { size: 6 });
      value(f.val, rightX + 4, ry + 8, { size: 7.5, width: half - 10 });
      ry += 18;
    });

    y += colH + 6;

    // ── 3. BANK DETAILS (two-column) ────────────────────────────────────────
    const bankH = 92;
    rect(leftX, y, half, bankH);
    rect(rightX, y, half, bankH);
    vline(rightX, y, y + bankH);

    fillRect(leftX, y, half, 14, LIGHT);
    label(
      "Ibiranga ikonte y’uwurungitse / Coordonnées bancaires du Demandeur / Applicant’s Bank Details",
      leftX + 3,
      y + 3,
      { size: 6, bold: true, width: half - 6 },
    );

    fillRect(rightX, y, half, 14, LIGHT);
    label(
      'Ibiranga ikonte y’uwakira / Coordonnées bancaires du Bénéficiaire / Payee’s Bank Details',
      rightX + 3,
      y + 3,
      { size: 6, bold: true, width: half - 6 },
    );

    // Applicant bank
    ly = y + 18;
    label('Inomeroy’ikonte / No. de Compte / Account No:', leftX + 4, ly, { size: 6 });
    value(senderAccount, leftX + 4, ly + 9, { size: 8, width: half - 10 });
    ly += 22;
    label("Amazina y’umunywanyi / Intitulé du compte / Account Name:", leftX + 4, ly, { size: 6 });
    value(senderName, leftX + 4, ly + 9, { size: 8, width: half - 10 });
    ly += 22;
    label('Ishami / Agence / Branch:', leftX + 4, ly, { size: 6 });
    value('INYENYERI', leftX + 4, ly + 9, { size: 8, width: half - 10 });

    // Payee bank
    ry = y + 18;
    label('Izina ry’Ibanki / Nom de la banque / Bank Name:', rightX + 4, ry, { size: 6 });
    value(beneficiaryBank, rightX + 4, ry + 9, { size: 8, width: half - 10 });
    ry += 20;
    label('Code ya SWIFT / SWIFT CODE / BIC:', rightX + 4, ry, { size: 6 });
    value(swiftBic, rightX + 4, ry + 9, { size: 8, width: half - 10 });
    ry += 20;
    label('Nimeroy’ikonte / Account no / IBAN:', rightX + 4, ry, { size: 6 });
    value(accountIban, rightX + 4, ry + 9, { size: 8, width: half - 10 });

    y += bankH + 6;

    // ── 4. DETAILS OF PAYMENT ───────────────────────────────────────────────
    const payH = 48;
    rect(M, y, contentW, payH);
    fillRect(M, y, contentW, 13, LIGHT);
    label(
      'Ibiranga irihwary’amahera / Détails du Paiement / Details of payment',
      M + 3,
      y + 3,
      { size: 7, bold: true },
    );

    label('Amafaranga / Devise / Currency:', M + 4, y + 18, { size: 6.5 });
    value(currency, M + 110, y + 17, { size: 9, width: 60 });

    label('Igitigiri mubiharuro / Montant en chiffres / Amount in Figures:', M + 180, y + 18, {
      size: 6.5,
    });
    value(amountFigures, M + 380, y + 17, { size: 9, width: contentW - 390 });

    label('Igitigiri mu ndome / Montant en lettres / Amount in words:', M + 4, y + 34, {
      size: 6.5,
    });
    fitValue(amountLetters, M + 200, y + 32, contentW - 210, 14, 8);

    y += payH + 6;

    // ── 5. TRANSFER AMOUNT / CHARGES TABLE ──────────────────────────────────
    const chargeH = 52;
    rect(M, y, contentW, chargeH);

    // Header row
    const cols = [
      { w: contentW * 0.28, t: 'Amafaranga arungitswe / Montant Transféré\nTransfer Amount' },
      { w: contentW * 0.18, t: 'Igiciro cokuvunja / Taux de change\n@ Rate (if forex)' },
      { w: contentW * 0.34, t: "Amafaranga y’amarundi / Francs Burundais (BIF)\nBurundian Francs" },
      { w: contentW * 0.20, t: 'Amajana / Centimes\nCents' },
    ];
    let cx = M;
    fillRect(M, y, contentW, 18, LIGHT);
    cols.forEach((c) => {
      label(c.t, cx + 2, y + 2, { size: 5.5, bold: true, width: c.w - 4 });
      vline(cx + c.w, y, y + chargeH);
      cx += c.w;
    });
    hline(M, M + contentW, y + 18);

    // Value row (transfer amount)
    value(amountFigures ? `${currency} ${amountFigures}` : '', M + 4, y + 24, {
      size: 8,
      width: cols[0].w - 8,
    });

    // Charges sub-rows
    label('Ibiciro vyokurungika / Frais du Transfert / Transfer charges', M + 4, y + 36, {
      size: 5.5,
    });
    label('Yose hamwe / Total (BIF)', M + 4, y + 44, { size: 5.5, bold: true });

    y += chargeH + 8;

    // ── 6. LEGAL DISCLAIMER ─────────────────────────────────────────────────
    const disclaimer =
      'Mu kurungika ayo mafaranga, iBanki ntabwo ibazwa ibibamugihe habaye uguhagarikwa ukwihenda, ukwibagiracanke ugucerwa bishobora gushika mu kurungika aya mafaranga / ' +
      "En effectuant ce transfert, la Banque dégage sa responsabilité en cas de mutilation, interruption, omission, d'erreurs ou retards pouvant survenir lors de l'exécution de ce transfert / " +
      'In making the transfer, the Bank shall not be liable for mutilation, interruption, omission, errors or delays occurring during execution of this transfer.';
    doc
      .font('Helvetica')
      .fontSize(5.8)
      .fillColor(BLACK)
      .text(disclaimer, M, y, { width: contentW, align: 'left', lineGap: 0.5 });
    y += doc.heightOfString(disclaimer, { width: contentW }) + 8;

    // ── 7. CUSTOMER SIGNATURE ───────────────────────────────────────────────
    label('Ahovyakiriwe / Reçu à / received at: ..................', M, y, { size: 7 });
    y += 12;
    label('Igikumuc’umunywanyi / Client / Customer Signature 1: …………', M, y, { size: 7 });
    label('Signature 2: ……...', M + contentW * 0.55, y, { size: 7 });
    y += 12;
    label('Time received ..................', M, y, { size: 7 });
    label('Biteweko umukono n’ikidodo / signé et cacheté par / Sign & Stamp', M + contentW * 0.4, y, {
      size: 6.5,
    });
    y += 16;

    // ── 8. OFFICIAL USE ONLY ────────────────────────────────────────────────
    rect(M, y, contentW, 78);
    fillRect(M, y, contentW, 12, LIGHT);
    label(
      'UNIQUEMENT POUR USAGE OFFICIEL / FOR OFFICIAL USE ONLY',
      M + 3,
      y + 2,
      { size: 7, bold: true, width: contentW - 6, align: 'center' },
    );

    let oy = y + 16;
    label(
      'Huzuzwa hagaterwako igikumun’umukozi w’I bank / Rempli et signé par un Agent de Banque / To be filled and signed by a bank Official',
      M + 4,
      oy,
      { size: 5.5, italic: true, width: contentW - 8 },
    );
    oy += 12;
    label('VYAKIRIWE / REÇU / RECEIPT: …………………..', M + 4, oy, { size: 6.5 });
    label(`Iginekerezo / Date: ${date || '……………………'}`, M + contentW * 0.45, oy, {
      size: 6.5,
    });
    oy += 12;
    label(
      'Ugusaba irungikwary’amahera Ryatanzwe na / Demande de transfert reçue de / Received fund transfer request form from:',
      M + 4,
      oy,
      { size: 6 },
    );
    value(senderName, M + 4, oy + 9, { size: 7.5, width: contentW - 10 });
    oy += 20;
    label(
      'Amafaranga angana (amafaranga n’igitigiri / D’un montant de (Devise & Montant) / Amounting to (Currency & Amount):',
      M + 4,
      oy,
      { size: 6 },
    );
    value(
      amountFigures ? `${currency} ${amountFigures}` : '',
      M + 4,
      oy + 9,
      { size: 7.5, width: contentW * 0.4 },
    );
    label('Mukibanzaca / En faveur de / In favour of:', M + contentW * 0.5, oy, { size: 6 });
    value(beneficiaryName, M + contentW * 0.5, oy + 9, {
      size: 7.5,
      width: contentW * 0.48,
    });
  }
}