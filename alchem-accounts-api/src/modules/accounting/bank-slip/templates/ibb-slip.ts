// templates/ibb-slip.ts
import { BaseSlip } from './base-slip';
import { SlipData } from '../interfaces/slip-data.interface';

export class IBBSlip extends BaseSlip {
  readonly bankCode = 'IBB';
  readonly templateNo = 2;

  draw(doc: PDFKit.PDFDocument, data: SlipData): void {
    const x = this.pageMargin;
    const width = doc.page.width - x * 2;
    let y = this.pageMargin;

    doc.font('Helvetica-Bold').fontSize(13).text("ORDRE DE PAIEMENT A L'INTERBANK BURUNDI", x, y, {
      align: 'center',
      width,
    });
    y += 25;

    y = this.twoColumnTable(
      doc,
      [
        ['Bénéficiaire & Adresse', `${data.beneficiary_name ?? ''} / ${data.beneficiary_address ?? ''}`],
        ['Banque & Compte', `${data.beneficiary_bank ?? ''} / ${data.account_iban ?? ''}`],
        ['Montant en lettres', data.amount_letters],
        ['Détails du Paiement', data.motif],
        ["Donneur d'ordre", `${data.sender_name ?? ''} / ${data.sender_address ?? ''}`],
      ],
      x,
      y,
      [160, width - 160],
    );
  }
}