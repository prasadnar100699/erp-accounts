// templates/bcb-slip.ts
import { PdfDoc } from '../interfaces/pdf-doc.type';
import { BaseSlip } from './base-slip';
import { SlipData } from '../interfaces/slip-data.interface';

export class BCBSlip extends BaseSlip {
  readonly bankCode = 'BCB';
  readonly templateNo = 1;

  draw(doc: PDFKit.PDFDocument, data: SlipData): void {
    const x = this.pageMargin;
    let y = this.pageMargin;
    const width = doc.page.width - x * 2;

    doc.font('Helvetica-Bold').fontSize(13).text('DEMANDE DE TRANSFERT', x, y, { align: 'center', width });
    y += 20;

    doc
      .font('Helvetica')
      .fontSize(9)
      .text("Je prie la Banque de Crédit de Bujumbura d'effectuer le transfert suivant :", x, y);
    y += 20;

    this.sectionTitle(doc, 'BÉNÉFICIAIRE (Ecrire en MAJUSCULES)', x, y, width);
    y += 18;
    y = this.twoColumnTable(
      doc,
      [
        ['NOM & PRENOM', data.beneficiary_name],
        ['ADRESSE', data.beneficiary_address],
        ['BANQUE', data.beneficiary_bank],
        ['CODE SWIFT/BIC', data.swift_bic],
        ['COMPTE / IBAN', data.account_iban],
        ['MONTANT (En Lettres)', data.amount_letters],
        ['MONTANT (En Chiffres)', data.amount_figures],
      ],
      x,
      y,
      [150, width - 150],
    );
    y += 10;

    this.sectionTitle(doc, "DONNEUR D'ORDRE (Ecrire en MAJUSCULES)", x, y, width);
    y += 18;
    y = this.twoColumnTable(
      doc,
      [
        ['NOM & PRENOM', data.sender_name],
        ['ADRESSE', data.sender_address],
        ['TEL / EMAIL', `${data.sender_phone ?? ''}  ${data.sender_email ?? ''}`],
        ['COMPTE A DEBITER', data.sender_account],
        ['MOTIF', data.motif],
        ['DATE', data.date],
      ],
      x,
      y,
      [150, width - 150],
    );
    y += 10;

    this.box(doc, x, y, width, 40);
    this.text(doc, `License No.: ${data.license_no ?? ''}`, x + 4, y + 6, { size: 7 });
    this.text(doc, `BIF A/c No: ${data.bif_account ?? ''}`, x + 4, y + 20, { size: 7 });

    doc
      .fontSize(6)
      .fillColor('#666666')
      .text(
        'Siège social : Bd. Patrice Emery LUMUMBA B.P. 300 - Bujumbura - BURUNDI · SWIFT : BCRBBIBI',
        x,
        doc.page.height - 40,
        { width, align: 'center' },
      );
  }
}