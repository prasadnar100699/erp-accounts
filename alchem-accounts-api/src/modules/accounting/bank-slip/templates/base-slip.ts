// templates/base-slip.ts
import PDFDocument from 'pdfkit';
import { PdfDoc } from '../interfaces/pdf-doc.type';
import { SlipData } from '../interfaces/slip-data.interface';
import { IBankSlip } from '../interfaces/bank-slip.interface';

export abstract class BaseSlip implements IBankSlip {
  abstract readonly bankCode: string;
  abstract readonly templateNo: number;

  protected readonly pageMargin = 36; // 0.5in

  getDefaultData(): SlipData {
    return {
      beneficiary_name: 'ABC International Trading Ltd',
      beneficiary_address: '123 Kibuye, Bujumbura',
      beneficiary_bank: 'Banque de la Republique du Burundi',
      swift_bic: 'BCBIBIDA',
      account_iban: '1234567890123456',
      amount_letters: 'EIGHT MILLION FIVE HUNDRED THOUSAND BURUNDIAN FRANCS ONLY',
      amount_figures: '8,500,000.00 BIF',
      sender_name: 'Alchem Industries SURL',
      sender_address: '13, rue de la victoire, P.O. Box 2491 Bujumbura, Burundi',
      sender_phone: 'Tel: +257 79 08 08 08',
      sender_email: 'finance@alchemind.com',
      sender_account: '01100162846-95 [USD]',
      motif: 'Payment In Advance',
      date: new Date().toLocaleDateString('en-GB'),
      bif_account: '[Company BIF account Number]',
      license_no: '[License number]',
    };
  }

  getEmptyData(): SlipData {
    const empty: SlipData = {};
    Object.keys(this.getDefaultData()).forEach((k) => (empty[k] = 'N/A'));
    return empty;
  }

  // ---------------------------------------------------------------
  // Drawing DSL
  // ---------------------------------------------------------------
  protected line(doc: PdfDoc, x1: number, y: number, x2: number, w = 0.5): void {
    doc.save().lineWidth(w).moveTo(x1, y).lineTo(x2, y).stroke().restore();
  }

  protected vline(doc: PdfDoc, x: number, y1: number, y2: number, w = 0.5): void {
    doc.save().lineWidth(w).moveTo(x, y1).lineTo(x, y2).stroke().restore();
  }

  protected box(doc: PdfDoc, x: number, y: number, w: number, h: number, lw = 0.5): void {
    doc.save().lineWidth(lw).rect(x, y, w, h).stroke().restore();
  }

  protected text(
    doc: PdfDoc,
    str: string,
    x: number,
    y: number,
    opts: { size?: number; bold?: boolean; align?: 'left' | 'center' | 'right'; width?: number } = {},
  ): void {
    doc
      .save()
      .font(opts.bold ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(opts.size ?? 9)
      .text(str, x, y, { align: opts.align ?? 'left', width: opts.width, lineBreak: false })
      .restore();
  }

  protected labeledField(
    doc: PdfDoc,
    label: string,
    value: string | undefined,
    x: number,
    y: number,
    rowWidth: number,
    size = 9,
  ): void {
    this.text(doc, label, x, y, { bold: true, size });
    const labelWidth = doc.font('Helvetica-Bold').fontSize(size).widthOfString(label);
    this.text(doc, value ?? 'N/A', x + labelWidth + 8, y, { size });
    this.line(doc, x, y + size + 3, x + rowWidth);
  }

  protected checkbox(doc: PdfDoc, x: number, y: number, size = 10): void {
    this.box(doc, x, y, size, size);
  }

  /**
   * Accepts (string | undefined) values because SlipData fields are all
   * optional — this is the single coercion point so bank templates never
   * need to write `?? ''` themselves.
   */
  protected twoColumnTable(
    doc: PdfDoc,
    rows: [string, string | undefined][],
    x: number,
    y: number,
    colWidths: [number, number],
    rowHeight = 18,
  ): number {
    let curY = y;
    for (const [label, value] of rows) {
      this.box(doc, x, curY, colWidths[0], rowHeight);
      this.box(doc, x + colWidths[0], curY, colWidths[1], rowHeight);
      this.text(doc, label, x + 4, curY + 5, { bold: true, size: 8 });
      this.text(doc, value ?? 'N/A', x + colWidths[0] + 4, curY + 5, { size: 8 });
      curY += rowHeight;
    }
    return curY;
  }

  protected sectionTitle(doc: PdfDoc, title: string, x: number, y: number, width: number): void {
    doc.save().rect(x, y, width, 18).fillAndStroke('#D3D3D3', '#000000');
    doc.fillColor('#000000').font('Helvetica-Bold').fontSize(10).text(title, x, y + 4, { align: 'center', width });
    doc.restore();
  }

  abstract draw(doc: PdfDoc, data: SlipData): void;
}