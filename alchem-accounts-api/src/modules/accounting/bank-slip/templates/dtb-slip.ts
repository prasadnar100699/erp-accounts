// templates/dtb-slip.ts
import { BaseSlip } from './base-slip';
import { SlipData } from '../interfaces/slip-data.interface';

export class DTBSlip extends BaseSlip {
  readonly bankCode = 'DTB';
  readonly templateNo = 5;

  draw(doc: PDFKit.PDFDocument, data: SlipData): void {
    const x = this.pageMargin;
    const width = doc.page.width - x * 2;
    let y = this.pageMargin;

    doc.font('Helvetica-Bold').fontSize(13).text('ORDRE DE PAIEMENT', x, y, { align: 'center', width });
    y += 25;

    y = this.twoColumnTable(
      doc,
      [
        ['Devise', data.currency],
        ['Montant en chiffres', data.amount_figures],
        ['Montant en lettres', data.amount_letters],
        ["Donneur d'ordre - Nom", data.sender_name],
        ['Adresse', data.sender_address],
        ['Bénéficiaire - Nom', data.beneficiary_name],
        ['Banque Bénéficiaire', data.beneficiary_bank],
        ['Code Swift', data.swift_bic],
        ['IBAN', data.account_iban],
      ],
      x,
      y,
      [170, width - 170],
    );
  }
}