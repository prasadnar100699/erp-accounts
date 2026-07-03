// templates/crdb-slip.ts
import { BaseSlip } from './base-slip';
import { SlipData } from '../interfaces/slip-data.interface';

export class CRDBSlip extends BaseSlip {
  readonly bankCode = 'CRDB';
  readonly templateNo = 3;

  getEmptyData(): SlipData {
    return {
      sender_name: '', sender_address: '', sender_phone: '', sender_email: '', sender_account: '',
      beneficiary_name: '', beneficiary_address: '', swift_bic: '', account_iban: '',
      beneficiary_bank: '', currency: '', amount_figures: '', amount_letters: '', motif: '',
    };
  }

  draw(doc: PDFKit.PDFDocument, data: SlipData): void {
    const x = this.pageMargin;
    const width = doc.page.width - x * 2;
    let y = this.pageMargin;

    doc.font('Helvetica-Bold').fontSize(10).text('CRDB BANK BURUNDI SA', x, y, { align: 'center', width });
    y += 30;
    doc
      .font('Helvetica-BoldOblique')
      .fontSize(9)
      .text("FORMULAIRE DE DEMANDE DE TRANSFERT D'ARGENT INTERNATIONAL", x, y, { align: 'center', width });
    y += 20;

    const half = width / 2;
    this.box(doc, x, y, half, 120);
    this.box(doc, x + half, y, half, 120);

    this.text(doc, "Détails du donneur d'ordre", x + 4, y + 4, { bold: true, size: 7 });
    this.text(doc, `Nom: ${data.sender_name ?? ''}`, x + 4, y + 16, { size: 7 });
    this.text(doc, `Adresse: ${data.sender_address ?? ''}`, x + 4, y + 28, { size: 7 });
    this.text(doc, `Tel: ${data.sender_phone ?? ''}`, x + 4, y + 40, { size: 7 });

    this.text(doc, 'Détails du Bénéficiaire', x + half + 4, y + 4, { bold: true, size: 7 });
    this.text(doc, `Nom: ${data.beneficiary_name ?? ''}`, x + half + 4, y + 16, { size: 7 });
    this.text(doc, `Adresse: ${data.beneficiary_address ?? ''}`, x + half + 4, y + 28, { size: 7 });
    this.text(doc, `Swift: ${data.swift_bic ?? ''}`, x + half + 4, y + 40, { size: 7 });
    this.text(doc, `Compte/IBAN: ${data.account_iban ?? ''}`, x + half + 4, y + 52, { size: 7 });

    y += 130;
    this.box(doc, x, y, width, 40);
    this.text(doc, `Devise: ${data.currency ?? ''}`, x + 4, y + 5, { size: 8 });
    this.text(doc, `Montant en chiffres: ${data.amount_figures ?? ''}`, x + 4, y + 18, { size: 8 });
    this.text(doc, `Montant en lettres: ${data.amount_letters ?? ''}`, x + 4, y + 30, { size: 8 });
  }
}