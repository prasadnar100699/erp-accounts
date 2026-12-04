// src/modules/accounting/cashier/services/cash-handover-print.service.ts
import { Injectable, Logger, StreamableFile } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import PDFDocument from 'pdfkit';

import { CashHandover } from '../../entities/cash-handover.entity';
import { numberToWords } from '../../bank-slip/utils/number-to-words';
import { CashHandoverService } from './cash-handover.service';

const ADDRESS =
  process.env.COMPANY_ADDRESS ||
  '13, Rue de la Victoire - B.P. 2491 Bujumbura, Burundi - Tel: 22 22 26 32 / 22 24 98 84 - NIF: 4000008291';
const LOGO =
  process.env.COMPANY_LOGO_PATH ||
  path.resolve(process.cwd(), 'storage', 'app-logo', 'alchem_logo_final.png');

@Injectable()
export class CashHandoverPrintService {
  private readonly logger = new Logger(CashHandoverPrintService.name);

  constructor(private readonly handovers: CashHandoverService) {}

  async generate(id: number): Promise<StreamableFile> {
    const row = await this.handovers.findOne(id);
    return new StreamableFile(await this.render(row), {
      type: 'application/pdf',
      disposition: `inline; filename="Cash_Handover_${row.handoverNo}.pdf"`,
    });
  }

  /** A4 portrait. */
  render(h: CashHandover): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margin: 0,
        info: { Title: `Cash_Handover_${h.handoverNo}` },
      });
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(Buffer.from(c)));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const L = 40;
      const W = 515;
      const R = L + W;
      const money = (n: number) =>
        Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });
      const dmy = (s: string) => s.slice(0, 10).split('-').reverse().join('/');

      const text = (
        value: string,
        x: number,
        y: number,
        width: number,
        o: { bold?: boolean; size?: number; align?: 'left' | 'center' | 'right' } = {},
      ) =>
        doc
          .font(o.bold ? 'Helvetica-Bold' : 'Helvetica')
          .fontSize(o.size ?? 9.5)
          .text(value, x, y, {
            width,
            height: (o.size ?? 9.5) + 3,
            align: o.align ?? 'left',
            ellipsis: true,
          });
      const box = (y: number, height: number, fill?: string) => {
        if (fill) doc.rect(L, y, W, height).fill(fill).fillColor('#000');
        doc.rect(L, y, W, height).stroke();
      };
      const vline = (x: number, y: number, height: number) =>
        doc.moveTo(x, y).lineTo(x, y + height).stroke();

      doc.lineWidth(0.7).strokeColor('#000').fillColor('#000');

      // Letterhead
      if (fs.existsSync(LOGO)) {
        doc.image(LOGO, L, 28, { fit: [200, 52] });
      } else {
        this.logger.warn(`Logo not found at ${LOGO}`);
      }
      text(ADDRESS, L, 86, W, { size: 7, align: 'center' });
      doc.moveTo(L, 99).lineTo(R, 99).stroke();
      text('CASH HANDOVER FORM', L, 111, W, { bold: true, size: 15, align: 'center' });
      text('Fiche de remise de caisse', L, 130, W, { size: 8.5, align: 'center' });

      // Header details
      let y = 150;
      const info: Array<[string, string, string, string]> = [
        ['Handover No.', h.handoverNo, 'Date', dmy(h.handoverDate)],
        ['Cashier', h.cashierName, 'Handover To', h.handedOverToName],
      ];
      info.forEach(([l1, v1, l2, v2]) => {
        box(y, 22);
        vline(L + 90, y, 22);
        vline(L + 270, y, 22);
        vline(L + 350, y, 22);
        text(l1, L + 6, y + 7, 80, { bold: true });
        text(v1, L + 96, y + 7, 170);
        text(l2, L + 276, y + 7, 70, { bold: true });
        text(v2, L + 356, y + 7, W - 362);
        y += 22;
      });

      // Denominations
      y += 16;
      const row = (
        a: string,
        b: string,
        c: string,
        o: { bold?: boolean; fill?: string } = {},
      ) => {
        box(y, 21, o.fill);
        vline(L + 175, y, 21);
        vline(L + 340, y, 21);
        text(a, L + 8, y + 6.5, 159, { bold: o.bold, align: 'right' });
        text(b, L + 183, y + 6.5, 149, { bold: o.bold, align: 'right' });
        text(c, L + 348, y + 6.5, W - 356, { bold: o.bold, align: 'right' });
        y += 21;
      };
      row('DENOMINATION (BIF)', 'NO. OF NOTES', 'AMOUNT (BIF)', { bold: true, fill: '#eeeeee' });
      const lines: Array<[number, number]> = [
        [500, h.qty500],
        [1000, h.qty1000],
        [2000, h.qty2000],
        [5000, h.qty5000],
        [10000, h.qty10000],
      ];
      lines.forEach(([d, q]) => row(money(d), money(q), q ? money(d * q) : '-'));

      box(y, 26, '#eeeeee');
      vline(L + 340, y, 26);
      text('TOTAL AMOUNT HANDED OVER (BIF)', L + 8, y + 8, 320, { bold: true, size: 10.5 });
      text(money(h.handoverAmount), L + 348, y + 7, W - 356, { bold: true, size: 12, align: 'right' });
      y += 26;

      box(y, 34);
      text('In words', L + 6, y + 6, 60, { bold: true });
      doc.font('Helvetica').fontSize(9).text(numberToWords(h.handoverAmount, 'BIF'), L + 96, y + 6, {
        width: W - 102,
        height: 24,
        ellipsis: true,
      });
      y += 34;

      // Cash position
      y += 16;
      const balance = (label: string, value: number, bold = false) => {
        box(y, 21);
        vline(L + 340, y, 21);
        text(label, L + 8, y + 6.5, 320, { bold });
        text(money(value), L + 348, y + 6.5, W - 356, { bold, align: 'right' });
        y += 21;
      };
      balance('Opening Cash', h.openingCash);
      balance("Today's Cash (received - paid)", h.todayCash);
      balance('Total Cash Before Handover', h.totalBefore, true);
      balance('Less: Amount Handed Over', h.handoverAmount);
      balance('Closing Balance After Handover', h.closingBalance, true);
      const diff =
        Math.round((Number(h.closingBalance) - (Number(h.totalBefore) - Number(h.handoverAmount))) * 100) / 100;
      if (diff !== 0) balance(diff < 0 ? 'Shortage' : 'Excess', Math.abs(diff));

      // Remarks
      y += 16;
      box(y, 58);
      text('Remarks', L + 6, y + 6, 80, { bold: true });
      doc.font('Helvetica').fontSize(9).text(h.remarks || '-', L + 96, y + 6, {
        width: W - 102,
        height: 48,
        ellipsis: true,
      });
      y += 58;

      // Signatures
      y += 70;
      const sign = (x: number, title: string, name: string) => {
        doc.moveTo(x, y).lineTo(x + 200, y).stroke();
        text(title, x, y + 6, 200, { bold: true, align: 'center' });
        text(name, x, y + 20, 200, { align: 'center' });
      };
      sign(L, 'SIGNATURE OF CASHIER', h.cashierName);
      sign(R - 200, 'SIGNATURE FOR RECEPTION', h.handedOverToName);

      if (h.status === 'CANCELLED') {
        doc.save();
        doc.rotate(-35, { origin: [297, 420] }).fillColor('#cc0000').opacity(0.18);
        text('CANCELLED', 47, 385, 500, { bold: true, size: 70, align: 'center' });
        doc.restore();
      }

      doc.end();
    });
  }
}
