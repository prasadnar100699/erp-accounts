// templates/bancobu-slip.ts
import { BaseSlip } from './base-slip';
import { SlipData } from '../interfaces/slip-data.interface';

export class BancobuSlip extends BaseSlip {
  readonly bankCode = 'BANCOBU';
  readonly templateNo = 7;

  draw(doc: PDFKit.PDFDocument, data: SlipData): void {
    const x = this.pageMargin;
    const width = doc.page.width - x * 2;
    let y = this.pageMargin;

    doc.font('Helvetica-Bold').fontSize(18).text('ORDRE DE PAIEMENT', x, y, { align: 'center', width });
    y += 30;

    y = this.twoColumnTable(
      doc,
      [
        ['Monnaie', data.currency],
        ['Montant en chiffres', data.amount_figures],
        ['Montant en lettres', data.amount_letters],
        ["Nom du Donneur d'ordre", data.sender_name],
        ['Adresse', data.sender_address],
        ['Nom du Bénéficiaire', data.beneficiary_name],
        ['Banque du Bénéficiaire', data.beneficiary_bank],
        ['IBAN', data.account_iban],
        ['Swift', data.swift_bic],
      ],
      x,
      y,
      [180, width - 180],
    );
  }
}