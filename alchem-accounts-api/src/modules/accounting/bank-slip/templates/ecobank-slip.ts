// templates/ecobank-slip.ts
import { BaseSlip } from './base-slip';
import { SlipData } from '../interfaces/slip-data.interface';

export class ECOBankSlip extends BaseSlip {
  readonly bankCode = 'ECOBANK';
  readonly templateNo = 4;

  draw(doc: PDFKit.PDFDocument, data: SlipData): void {
    const x = this.pageMargin;
    const width = doc.page.width - x * 2;
    let y = this.pageMargin;

    doc.font('Helvetica-Bold').fontSize(11).text('FUNDS TRANSFER FORM / ORDRE DE VIREMENT', x, y, {
      align: 'center',
      width,
    });
    y += 25;

    y = this.twoColumnTable(
      doc,
      [
        ['Applicant Name', data.sender_name],
        ['Address', data.sender_address],
        ['Debit Account', data.sender_account],
        ['Currency', data.currency],
        ['Amount', data.amount_figures],
        ['Amount in Words', data.amount_letters],
        ['Beneficiary Name', data.beneficiary_name],
        ['Beneficiary Bank', data.beneficiary_bank],
        ['Swift Code', data.swift_bic],
        ['IBAN', data.account_iban],
      ],
      x,
      y,
      [160, width - 160],
    );
  }
}