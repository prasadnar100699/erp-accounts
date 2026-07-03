// templates/bbci-slip.ts
import { BaseSlip } from './base-slip';
import { SlipData } from '../interfaces/slip-data.interface';

export class BBCISlip extends BaseSlip {
  readonly bankCode = 'BBCI';
  readonly templateNo = 6;

  draw(doc: PDFKit.PDFDocument, data: SlipData): void {
    const x = this.pageMargin;
    const width = doc.page.width - x * 2;
    let y = this.pageMargin;

    doc
      .font('Helvetica-Bold')
      .fontSize(10)
      .text("BANQUE BURUNDAISE POUR LE COMMERCE ET L'INVESTISSEMENT S.M.", x, y, { align: 'center', width });
    y += 20;
    doc.fontSize(11).text('ORDRE DE PAIEMENT EN MONNAIES ETRANGERES', x, y, { align: 'center', width });
    y += 25;

    y = this.twoColumnTable(
      doc,
      [
        ["Donneur d'ordre", data.sender_name],
        ['Adresse', data.sender_address],
        ['Bénéficiaire', data.beneficiary_name],
        ['Banque du bénéficiaire', data.beneficiary_bank],
        ['Compte N°', data.account_iban],
        ['Montant', data.amount_figures],
        ['Montant en lettres', data.amount_letters],
      ],
      x,
      y,
      [180, width - 180],
    );
  }
}