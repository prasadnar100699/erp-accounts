import { Injectable, StreamableFile } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import * as fs from 'fs';
import * as path from 'path';
import { DailyCashReportQueryDto } from '../dto/daily-cash-report.dto';
import { DailyCashReportService } from './daily-cash-report.service';

@Injectable()
export class DailyCashReportPrintService {
  constructor(private readonly reports: DailyCashReportService) {}

  async generateFlow(q: DailyCashReportQueryDto): Promise<StreamableFile> {
    const result = await this.reports.getReport(q);
    const buffer = await this.renderFlow(result.data);
    return new StreamableFile(buffer, { type: 'application/pdf', disposition: `inline; filename=\"Daily_Cash_Flow_${q.fromDate}_${q.toDate}.pdf\"` });
  }

  private renderFlow(r: any): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const margin = 34;
      const doc = new PDFDocument({ size: 'A4', margin, bufferPages: true, info: { Title: 'Daily Cash Flow Statement' } });
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(Buffer.from(c)));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
      const logo = process.env.COMPANY_LOGO_PATH || path.resolve(process.cwd(), 'storage', 'app-logo', 'alchem_logo_final.png');
      const company = process.env.COMPANY_NAME || 'ALCHEM';
      const address = process.env.COMPANY_ADDRESS || '';
      const contacts = [process.env.COMPANY_PHONE, process.env.COMPANY_EMAIL, process.env.COMPANY_WEBSITE].filter(Boolean).join(' | ');
      const money = (v: any) => Number(v ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      const header = () => {
        const y = doc.y;
        if (fs.existsSync(logo)) doc.image(logo, margin, 28, { fit: [118, 42] });
        doc.font('Helvetica-Bold').fontSize(14).text(company, 165, 30, { width: 395, align: 'right' });
        if (address) doc.font('Helvetica').fontSize(7).text(address, 165, 48, { width: 395, align: 'right' });
        doc.moveTo(margin, 78).lineTo(561, 78).lineWidth(0.8).stroke();
        doc.font('Helvetica-Bold').fontSize(12).text('DAILY CASH FLOW STATEMENT', margin, 88, { align: 'center' });
        doc.font('Helvetica').fontSize(8).text(`Period: ${r.range.fromDate} to ${r.range.toDate}`, { align: 'center' });
        doc.moveDown(1);
      };
      const section = (name: string) => {
        if (doc.y > 735) doc.addPage();
        doc.moveDown(0.35).font('Helvetica-Bold').fontSize(9).fillColor('#1f2937').text(name.toUpperCase());
        doc.moveTo(margin, doc.y + 2).lineTo(561, doc.y + 2).lineWidth(0.4).stroke();
        doc.moveDown(0.45).fillColor('#000');
      };
      const row = (label: string, value: any, bold = false) => {
        if (doc.y > 750) doc.addPage();
        const y = doc.y; doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8).text(label, margin + 4, y, { width: 380 });
        doc.text(money(value), 430, y, { width: 125, align: 'right' }); doc.moveDown(0.35);
      };
      header();
      doc.on('pageAdded', () => {
        if (fs.existsSync(logo)) doc.image(logo, margin, 24, { fit: [90, 32] });
        doc.font('Helvetica-Bold').fontSize(10).text(company, 165, 27, { width: 395, align: 'right' });
        doc.font('Helvetica').fontSize(7).text(`DAILY CASH FLOW STATEMENT | ${r.range.fromDate} to ${r.range.toDate}`, 165, 43, { width: 395, align: 'right' });
        doc.moveTo(margin, 66).lineTo(561, 66).lineWidth(0.6).stroke();
        doc.y = 78;
      });
      section('Cash Sale - Cash Client');
      (r.cashSales?.rows ?? []).forEach((x: any) => row(x.department, x.cashInHand - x.creditNote));
      row('TOTAL CASH SALE', r.cashSales?.totals?.totalSaleCash, true);
      section('Cash Sales Receipts by Payment Mode');
      row(`Cash Receipts (${r.cashSalesReceipts?.totals?.cashCount ?? 0})`, r.cashSalesReceipts?.totals?.cash, true);
      row(`IBB M Plus Receipts (${r.cashSalesReceipts?.totals?.ibbMPlusCount ?? 0})`, r.cashSalesReceipts?.totals?.ibbMPlus, true);
      row(`TOTAL CASH SALES RECEIPTS (${r.cashSalesReceipts?.totals?.count ?? 0})`, r.cashSalesReceipts?.totals?.total, true);
      (r.cashSalesReceipts?.rows ?? []).forEach((x: any) =>
        row(`${x.date} | ${x.invoiceNo} | ${x.receiptNo} | ${x.receivedFrom} | ${x.paymentMode}`, x.amount),
      );
      section('Credit Sale - Credit Client (Not Included in Cash in Hand)');
      (r.creditSales?.rows ?? []).forEach((x: any) => row(x.department, x.creditSaleAmount));
      row('TOTAL CREDIT SALES', r.creditSales?.totals?.creditSaleAmount, true);
      section('Other Cash Received');
      (r.otherCashReceived?.rows ?? []).forEach((x: any) => row(`${x.date} | ${x.type} | ${x.receivedFrom || ''} | ${x.description || ''}`, x.amount));
      row('TOTAL OTHER CASH RECEIVED', r.otherCashReceived?.total, true);
      section('Expenses');
      (r.expenses?.groups ?? []).forEach((g: any) => {
        doc.font('Helvetica-Bold').fontSize(8).text(g.label);
        (g.rows ?? []).forEach((x: any) => row(`${x.date} | ${x.party} | ${x.expenseName || ''} | ${x.description} | Approved: ${x.approvedBy || '-'}`, x.amount));
        row(`Total ${g.label}`, g.total, true);
      });
      section('Cash Summary');
      row('Opening Cash Balance', r.cashSummary?.openingCashBalance);
      row('Total Cash Received', r.cashSummary?.totalCashCollected);
      row('Total Expenses Paid', r.expenses?.total);
      row('Cash After Expenses', r.cashSummary?.cashAfterExpenses, true);
      const range = doc.bufferedPageRange();
      for (let i = range.start; i < range.start + range.count; i++) {
        doc.switchToPage(i);
        const footerY = doc.page.height - 36;
        doc.moveTo(margin, footerY - 7).lineTo(561, footerY - 7).lineWidth(0.4).stroke();
        doc.font('Helvetica').fontSize(6.5).fillColor('#555').text(contacts, margin, footerY, { width: 420, lineBreak: false });
        doc.text(`Page ${i + 1} of ${range.count}`, 470, footerY, { width: 90, align: 'right', lineBreak: false });
      }
      doc.end();
    });
  }

  async generate(id: number, user: any): Promise<StreamableFile> {
    const result = await this.reports.getHandoverReport(id, user);
    const report = result.data;
    const buffer = await this.render(report);
    return new StreamableFile(buffer, {
      type: 'application/pdf',
      disposition: `inline; filename="${report.report_no || `Daily_Cash_Report_${id}`}.pdf"`,
    });
  }

  private render(r: any): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', margin: 42, info: { Title: `Daily Cash Report ${r.report_no}` } });
      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
      const money = (value: any) => Number(value ?? 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
      const formatDate = (value: any) => {
        const raw = value instanceof Date
          ? `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`
          : String(value ?? '').slice(0, 10);
        return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw.split('-').reverse().join('/') : raw;
      };
      const date = formatDate(r.report_date);
      const line = (label: string, value: any, bold = false) => {
        const y = doc.y;
        doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9.5).text(label, 48, y, { width: 330 });
        doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9.5).text(money(value), 390, y, { width: 150, align: 'right' });
        doc.moveDown(0.45);
      };

      doc.font('Helvetica-Bold').fontSize(17).text('DAILY CASH REPORT', { align: 'center' });
      doc.moveDown(0.25);
      doc.font('Helvetica').fontSize(9).text(`Report No: ${r.report_no}     Date: ${date}`, { align: 'center' });
      doc.moveDown(1);
      doc.font('Helvetica-Bold').fontSize(10).text('HANDOVER INFORMATION');
      doc.moveDown(0.35);
      doc.font('Helvetica').fontSize(9.5)
        .text(`Handover No: ${r.handover_no}`)
        .text(`Cashier: ${r.cashier_name}`)
        .text(`Handed Over To: ${r.handed_over_to_name}`)
        .text(`Status: ${r.status}`);
      doc.moveDown(0.8);
      doc.font('Helvetica-Bold').fontSize(10).text('CASH SUMMARY');
      doc.moveDown(0.5);
      line('Opening Cash', r.opening_cash);
      line('Cash Received', r.cash_received);
      line('Cash Paid', r.cash_paid);
      line('Actual Cash to be Handed Over', r.actual_cash, true);
      line('Cash Handed Over', r.handover_amount);
      line('Cash Difference (Actual Cash - Handover)', r.cash_difference, true);
      doc.moveDown(0.5);
      doc.font('Helvetica-Bold').fontSize(10).text('DENOMINATION DETAILS');
      doc.moveDown(0.4);
      const denoms: Array<[number, number]> = [
        [100, Number(r.qty_100)], [500, Number(r.qty_500)], [1000, Number(r.qty_1000)],
        [2000, Number(r.qty_2000)], [5000, Number(r.qty_5000)], [10000, Number(r.qty_10000)],
      ];
      doc.font('Helvetica-Bold').fontSize(8.5).text('Denomination', 48, doc.y, { continued: true, width: 160 });
      doc.text('Quantity', { continued: true, width: 120, align: 'right' });
      doc.text('Total (BIF)', { width: 170, align: 'right' });
      doc.moveDown(0.2);
      denoms.forEach(([denom, qty]) => {
        const y = doc.y;
        doc.font('Helvetica').fontSize(8.5).text(money(denom), 48, y, { continued: true, width: 160 });
        doc.text(money(qty), { continued: true, width: 120, align: 'right' });
        doc.text(money(denom * qty), { width: 170, align: 'right' });
        doc.moveDown(0.15);
      });
      doc.moveDown(0.6);
      doc.font('Helvetica-Bold').fontSize(10).text('CASH TRANSACTIONS');
      doc.moveDown(0.35);
      const headersY = doc.y;
      doc.font('Helvetica-Bold').fontSize(7.5)
        .text('Date', 48, headersY, { width: 62 })
        .text('Type / Reference', 112, headersY, { width: 190 })
        .text('Direction', 306, headersY, { width: 65 })
        .text('Amount', 375, headersY, { width: 165, align: 'right' });
      doc.moveDown(0.5);
      (r.lines ?? []).forEach((entry: any) => {
        if (doc.y > 735) doc.addPage();
        const y = doc.y;
        const d = formatDate(entry.transactionDate ?? entry.transaction_date);
        const sourceType = entry.sourceType ?? entry.source_type ?? '';
        const sourceRef = entry.sourceRef ?? entry.source_ref ?? '';
        const voucherNumber = entry.voucherNumber ?? entry.voucher_number ?? '';
        const transactionId = entry.cashTransactionId ?? entry.cash_transaction_id;
        const ref = `${sourceType} ${sourceRef || voucherNumber}`.trim();
        doc.font('Helvetica').fontSize(7.2)
          .text(d, 48, y, { width: 62 })
          .text(ref || `CT-${transactionId}`, 112, y, { width: 190, ellipsis: true })
          .text(entry.direction || '', 306, y, { width: 65 })
          .text(money(entry.amount), 375, y, { width: 165, align: 'right' });
        doc.moveDown(0.35);
      });
      if (r.handover_remarks) {
        doc.moveDown(0.6);
        doc.font('Helvetica-Bold').fontSize(9).text('Remarks');
        doc.font('Helvetica').fontSize(9).text(String(r.handover_remarks));
      }
      if (r.status === 'CANCELLED') {
        doc.moveDown(0.7);
        doc.fillColor('#b91c1c').font('Helvetica-Bold').fontSize(18).text('CANCELLED', { align: 'center' });
        doc.fillColor('#000');
        if (r.cancel_reason) doc.font('Helvetica').fontSize(9).text(`Reason: ${r.cancel_reason}`);
      }
      doc.moveDown(2);
      doc.font('Helvetica').fontSize(8).text('Prepared / Handed Over By', 48, doc.y, { width: 220 });
      doc.text('Verified / Received By', 330, doc.y - 10, { width: 210, align: 'right' });
      doc.end();
    });
  }
}
