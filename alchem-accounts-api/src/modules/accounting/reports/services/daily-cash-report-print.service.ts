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
    return new StreamableFile(buffer, { type: 'application/pdf', disposition: `inline; filename=\"Daily_Cash_Flow_${result.data.range.fromDate}.pdf\"` });
  }

  private renderFlow(r: any): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const margin = 28;
      const pageWidth = 595.28;
      const contentWidth = pageWidth - margin * 2;
      const doc = new PDFDocument({
        size: 'A4',
        margin,
        bufferPages: true,
        info: { Title: 'Daily Cash Report' },
      });
      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const logo = process.env.COMPANY_LOGO_PATH
        || path.resolve(process.cwd(), 'storage', 'app-logo', 'alchem_logo_final.png');
      const address = process.env.COMPANY_ADDRESS || '';
      const contacts = [
        process.env.COMPANY_PHONE,
        process.env.COMPANY_EMAIL,
        process.env.COMPANY_WEBSITE,
      ].filter(Boolean).join(' | ');
      const money = (value: any) => Number(value ?? 0).toLocaleString('en-US', {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
      });
      const dateLabel = (value: any) => {
        if (!value) return '';

        const date = value instanceof Date ? value : new Date(value);

        if (!Number.isNaN(date.getTime())) {
          const day = String(date.getDate()).padStart(2, '0');
          const month = String(date.getMonth() + 1).padStart(2, '0');
          const year = date.getFullYear();

          return `${day}.${month}.${year}`;
        }

        return String(value);
      };
      const reportDate = dateLabel(r.range?.fromDate);
      const tableWidths = [120, 76, 190, 95, 58];
      const tableHeaders = ['Paid to', 'Amount', 'Narration', 'Authorization', 'B / BC / NB'];
      const tableX = margin;

      const drawPageHeader = (firstPage: boolean) => {
        if (firstPage && fs.existsSync(logo)) {
          try { doc.image(logo, margin, 22, { fit: [105, 38] }); } catch { /* optional logo */ }
        }
        if (firstPage) {
          // Keep the logo, but do not print the company name separately.
          if (address) {
            doc.font('Helvetica').fontSize(7).text(address, margin + 112, 40, {
              width: contentWidth - 112,
              align: 'right',
            });
          }
          doc.moveTo(margin, 66).lineTo(pageWidth - margin, 66).lineWidth(0.7).stroke();
          doc.rect(margin, 75, contentWidth, 23).fillAndStroke('#f6e2a4', '#222');
          doc.fillColor('#000').font('Helvetica-Bold').fontSize(10)
            .text(`DAILY CASH REPORT AS ON ${reportDate}`, margin + 4, 82, {
              width: contentWidth - 8,
              align: 'center',
            });
          doc.y = 106;
          drawSectionTitle('EXECUTIVE KPI SUMMARY');
          const kpiRows = [
            ['Opening Cash Balance', money(r.cashSummary?.openingCashBalance)],
            ['Cash Sales Received', money(r.cashSummary?.netTotalSalesCash)],
            ['Credit Client Cash Received', money(r.creditSales?.totals?.cashInHand)],
            ['Other Cash Received', money(r.otherCashReceived?.cashTotal)],
            ['IBB M Plus Received', money(r.cashSummary?.totalIbbMPlusReceived)],
            ['Total Expenses Paid', money(r.expenses?.total)],
            ['Cash After Expenses', money(r.cashSummary?.cashAfterExpenses)],
            ['Net Sales Created', money(r.salesInvoiceRegister?.totals?.netAmount)],
            ['Sales Outstanding', money(r.salesInvoiceRegister?.totals?.outstandingAmount)],
          ];
          drawTable(kpiRows, { headers: ['KPI', 'Amount (BIF)'], widths: [contentWidth - 110, 110], boldRows: new Set([6]) });
          doc.moveDown(0.35);
        } else {
          if (fs.existsSync(logo)) {
            try { doc.image(logo, margin, 18, { fit: [72, 26] }); } catch { /* optional logo */ }
          }
          doc.font('Helvetica-Bold').fontSize(8).text(
            `DAILY CASH REPORT AS ON ${reportDate}`,
            margin + 78,
            25,
            { width: contentWidth - 78, align: 'right' },
          );
          doc.moveTo(margin, 52).lineTo(pageWidth - margin, 52).lineWidth(0.5).stroke();
          doc.y = 62;
        }
      };

      const ensureSpace = (height: number) => {
        const footerReserve = 42;
        if (doc.y + height > doc.page.height - margin - footerReserve) {
          doc.addPage();
          drawPageHeader(false);
        }
      };

      const drawSectionTitle = (title: string) => {
        ensureSpace(26);
        const y = doc.y;
        doc.rect(tableX, y, contentWidth, 19).fillAndStroke('#e8e8e8', '#222');
        doc.fillColor('#000').font('Helvetica-Bold').fontSize(8.2)
          .text(title.toUpperCase(), tableX + 4, y + 5, {
            width: contentWidth - 8,
            align: 'center',
          });
        doc.y = y + 19;
      };

      const cellText = (value: any) => String(value ?? '-').trim() || '-';

      const drawTable = (
        rows: Array<Array<any>>,
        options: { headers?: string[]; widths?: number[]; boldRows?: Set<number> } = {},
      ) => {
        const widths = options.widths ?? tableWidths;
        const headers = options.headers ?? tableHeaders;
        const fontSize = 7;
        const paddingX = 3;
        const paddingY = 3;
        const drawRow = (values: any[], bold: boolean, header = false) => {
          const texts = values.map(cellText);
          doc.font(header || bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(header ? 7 : fontSize);
          const heights = texts.map((text, index) => doc.heightOfString(text, {
            width: widths[index] - paddingX * 2,
            align: index === 1 ? 'right' : (header ? 'center' : 'left'),
            lineGap: 0,
          }));
          const rowHeight = Math.max(header ? 18 : 15, ...heights.map((height) => height + paddingY * 2));
          ensureSpace(rowHeight);
          const y = doc.y;
          let x = tableX;
          texts.forEach((text, index) => {
            const width = widths[index];
            doc.rect(x, y, width, rowHeight).lineWidth(0.45).stroke('#333');
            if (header) doc.rect(x, y, width, rowHeight).fillAndStroke('#f1f1f1', '#333');
            doc.fillColor('#000')
              .font(header || bold ? 'Helvetica-Bold' : 'Helvetica')
              .fontSize(header ? 7 : fontSize)
              .text(text, x + paddingX, y + paddingY, {
                width: width - paddingX * 2,
                height: rowHeight - paddingY * 2,
                align: index === 1 ? 'right' : (header ? 'center' : 'left'),
                lineGap: 0,
              });
            x += width;
          });
          doc.y = y + rowHeight;
        };
        drawRow(headers, true, true);
        rows.forEach((row, index) => drawRow(row, options.boldRows?.has(index) ?? false));
      };

      const summaryRows = (
        groups: any[],
        direction: 'received' | 'paid',
      ): Array<Array<any>> => groups.map((group) => {
        const cash = Number(group.cash ?? 0);

        return [
          group.type ?? group.label ?? 'Other',
          money(Number(group.total ?? cash)),
          `Cash: ${money(cash)}`,
          '-',
          direction === 'received' ? 'RECEIVED' : 'PAID',
        ];
      });

      const departmentRows = (rows: any[]): Array<Array<any>> => rows.map((item) => {
        const cash = Number(item.cashInHand ?? 0);
        const mplus = Number(item.mplus ?? 0);
        return [
          item.department ?? 'Unassigned / On Account',
          money(cash + mplus),
          `Cash: ${money(cash)} | IBB M Plus: ${money(mplus)}`,
          '-',
          'RECEIVED',
        ];
      });

      drawPageHeader(true);

      // Cash and credit client blocks follow the paired SALES CASH / CREDIT SALES
      // arrangement in the reference PDF, with department totals rather than
      // individual transaction rows.
      drawSectionTitle('Sales Cash / Cash Client and Credit Sales / Credit Client');
      const drawPairedDepartments = () => {
        const gap = 8;
        const blockWidth = (contentWidth - gap) / 2;
        const blockHeaders = ['Department', 'Cash', 'IBB M Plus', 'Total'];
        const blockWidths = [blockWidth * 0.37, blockWidth * 0.20, blockWidth * 0.21, blockWidth * 0.22];
        const drawBlock = (x: number, title: string, section: any) => {
          const drawSmallRow = (values: any[], header = false, bold = false) => {
            const texts = values.map(cellText);
            doc.font(header || bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(6.2);
            const heights = texts.map((text, i) => doc.heightOfString(text, {
              width: blockWidths[i] - 4,
              align: i === 0 ? 'left' : 'right',
            }));
            const height = Math.max(17, ...heights.map((h) => h + 4));
            ensureSpace(height);
            const y = doc.y;
            let cx = x;
            texts.forEach((text, i) => {
              doc.rect(cx, y, blockWidths[i], height).lineWidth(0.4).stroke('#333');
              if (header) doc.rect(cx, y, blockWidths[i], height).fillAndStroke('#f1f1f1', '#333');
              doc.fillColor('#000').font(header || bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(6.2)
                .text(text, cx + 2, y + 2, {
                  width: blockWidths[i] - 4,
                  height: height - 4,
                  align: i === 0 ? (header ? 'center' : 'left') : 'right',
                });
              cx += blockWidths[i];
            });
            doc.y = y + height;
          };
          doc.font('Helvetica-Bold').fontSize(7).text(title, x, doc.y + 3, {
            width: blockWidth,
            align: 'center',
          });
          doc.moveDown(0.45);
          drawSmallRow(blockHeaders, true);
          const dataRows = section?.rows ?? [];
          dataRows.forEach((row: any) => drawSmallRow([
            row.department,
            money(row.cashInHand),
            money(row.mplus),
            money(Number(row.cashInHand ?? 0) + Number(row.mplus ?? 0)),
          ]));
          const totals = section?.totals ?? {};
          drawSmallRow([
            'TOTAL',
            money(totals.cashInHand),
            money(totals.mplus),
            money(Number(totals.cashInHand ?? 0) + Number(totals.mplus ?? 0)),
          ], false, true);
        };

        // Render each block at the same starting y. If the first block spans
        // multiple pages, use stacked blocks to avoid split/overlap.
        const cashRows = r.cashSales?.rows ?? [];
        const creditRows = r.creditSales?.rows ?? [];
        if (cashRows.length <= 9 && creditRows.length <= 9) {
          const startY = doc.y;
          const leftX = tableX;
          const rightX = tableX + blockWidth + gap;
          drawBlock(leftX, 'SALES CASH - CASH CLIENT', r.cashSales);
          const leftEnd = doc.y;
          doc.y = startY;
          drawBlock(rightX, 'CREDIT SALES - CREDIT CLIENT', r.creditSales);
          doc.y = Math.max(leftEnd, doc.y) + 5;
        } else {
          drawBlock(tableX, 'SALES CASH - CASH CLIENT', r.cashSales);
          doc.moveDown(0.5);
          drawBlock(tableX, 'CREDIT SALES - CREDIT CLIENT', r.creditSales);
        }
      };
      drawPairedDepartments();

      if (Array.isArray(r.warnings) && r.warnings.length) {
        ensureSpace(18 + r.warnings.length * 16);
        const warningText = r.warnings.map((warning: string) => `- ${warning}`).join('\n');
        doc.font('Helvetica').fontSize(7);

        const warningHeight = doc.heightOfString(
          warningText,
          { width: contentWidth - 12 }
        ) + 10;
        doc.rect(tableX, doc.y, contentWidth, warningHeight).fillAndStroke('#fff7e6', '#d48806');
        doc.fillColor('#874d00').font('Helvetica').fontSize(7)
          .text(warningText, tableX + 6, doc.y + 5, { width: contentWidth - 12 });
        doc.y += warningHeight + 5;
      }

      drawSectionTitle('OTHER CASH RECEIVED');
      const otherRows = summaryRows(r.otherCashReceived?.groups ?? [], 'received');
      otherRows.push([
        'TOTAL OTHER CASH RECEIVED',
        money(r.otherCashReceived?.total),
        `Cash: ${money(r.otherCashReceived?.cashTotal)}`,
        '-',
        '',
      ]);
      drawTable(otherRows, { boldRows: new Set([otherRows.length - 1]) });

      drawSectionTitle('CASH PAID / EXPENSES');
      const expenseRows = summaryRows(r.expenses?.groups ?? [], 'paid');
      expenseRows.push([
        'TOTAL CASH PAID',
        money(r.expenses?.total),
        `Cash: ${money(r.expenses?.cashTotal)}`,
        '-',
        '',
      ]);
      drawTable(expenseRows, { boldRows: new Set([expenseRows.length - 1]) });

      drawSectionTitle('TOTAL SALES REPORT - DEPARTMENT WISE KPI');
      drawTable((r.salesDepartmentSummary ?? []).map((row: any) => [
        row.department, money(row.cashSales), money(row.creditSales), money(row.creditNoteAmount),
        money(row.totalSales), money(row.received), money(row.outstanding), String(row.invoiceCount ?? 0),
      ]), { headers: ['Department', 'Cash Sales', 'Credit Sales', 'Credit Note', 'Net Sales', 'Received', 'Outstanding', 'Invoices'], widths: [90, 65, 65, 60, 65, 65, 65, contentWidth - 475] });

      const transactions = r.detailedTransactions ?? [];
      const expenseDetailRows = (rows: any[]) => rows.map((row: any) => {
        const expenseDetails = [
          row.narration,
          row.expenseNames,
          row.expenseDescription,
        ].filter((value) => value && String(value).trim());

        return [
          dateLabel(row.transactionDate),
          row.reference,
          row.payeeOrParty,
          `${money(row.amount)} ${row.currencyCode || 'BIF'}`,
          row.paymentMode || '-',
          expenseDetails.join('\n'),
        ];
      });
      const expenseHeaders = ['Date', 'Voucher', 'Employee / Payee', 'Amount', 'Mode', 'Expense Details'];
      const expenseWidths = [45, 65, 95, 65, 55, contentWidth - 325];
      const otherReceivedRows = transactions.filter((row: any) => row.direction === 'IN' && !['CASH_SALES_INVOICE', 'AR_RECEIPT'].includes(row.sourceType));
      drawSectionTitle('SECTION 2 - OTHER CASH RECEIVED - COMPLETE TRANSACTION DETAILS');
      drawTable(expenseDetailRows(otherReceivedRows), { headers: expenseHeaders, widths: expenseWidths });

      const hrmsRows = transactions.filter((row: any) => ['EMPLOYEE_CLAIM', 'EMPLOYEE_ADVANCE'].includes(row.sourceType));
      drawSectionTitle('SECTION 3 - HRMS EXPENSES PAID');
      drawTable(expenseDetailRows(hrmsRows), { headers: expenseHeaders, widths: expenseWidths });

      const stiRows = transactions.filter((row: any) => row.sourceType === 'STI_EXPENSE');
      drawSectionTitle('SECTION 4 - STI EXPENSES PAID - GROUP / INVOICES / R1 / R2 / ACCOUNTING');
      drawTable(stiRows.map((row: any) => {
        const invoices = Array.isArray(row.stiInvoices) && row.stiInvoices.length
          ? row.stiInvoices
          : (row.expenseNo ? [row] : []);
        const invoiceLines = (field: string, fallback = '-') => invoices
          .map((invoice: any) => `${invoice.expenseNo || '-'}: ${invoice[field] || fallback}`)
          .join('\n') || '-';
        const salesInvoices = invoices
          .map((invoice: any) => `${invoice.expenseNo || '-'}: ${invoice.salesInvoiceNo || '-'}`)
          .join('\n') || '-';
        const originalAmounts = invoices
          .map((invoice: any) => `${invoice.expenseNo || '-'}: ${money(invoice.originalAmount ?? invoice.sourceOriginalAmount ?? 0)}`)
          .join('\n') || '-';
        const invoiceAccounting = invoices.map((invoice: any) => [
          `${invoice.expenseNo || '-'} — Posted: ${money(invoice.postedAmount)}; Remaining: ${money(invoice.remainingAmount)}`,
          invoice.remarks || invoice.accountingNarration || '',
          `Voucher: ${invoice.voucherNumber || '-'}; Journal: ${invoice.journalEntryId || '-'}`,
        ].filter(Boolean).join('\n')).join('\n\n') || '-';
        return [
          row.stiGroupNo || row.reference || '-',
          invoices.map((invoice: any) => invoice.expenseNo || '-').join('\n') || '-',
          dateLabel(row.transactionDate),
          salesInvoices,
          originalAmounts,
          `R1:\n${invoiceLines('r1')}\n\nR2:\n${invoiceLines('r2')}`,
          `${money(row.amount)} ${row.currencyCode || 'BIF'}\n${row.paymentMode || '-'}`,
          invoiceAccounting,
        ];
      }), {
        headers: [
          'STI Group', 'STI Invoices', 'Date', 'Sales Invoices',
          'Original Amounts', 'R1 / R2', 'Group Payment', 'Invoice Accounting / Remarks',
        ],
        widths: [38, 62, 62, 67, 65, 80, 65, contentWidth - 439],
      });

      const otherPaidRows = transactions.filter((row: any) => row.direction === 'OUT' && !['EMPLOYEE_CLAIM', 'EMPLOYEE_ADVANCE', 'STI_EXPENSE'].includes(row.sourceType));
      drawSectionTitle('SECTION 5 - OTHER CASH PAID - EXCLUDING HRMS AND STI');
      drawTable(expenseDetailRows(otherPaidRows), { headers: expenseHeaders, widths: expenseWidths });

      drawSectionTitle('ALL CASH TRANSACTIONS - COMPLETE DETAILS');
      const detailRows = (r.detailedTransactions ?? []).map((row: any) => {
        const isSti = row.sourceType === 'STI_EXPENSE';
        const details: string[] = [
          row.paymentMode,
          row.narration,
          row.expenseNames,
          row.expenseDescription,
        ].filter((value) => value && String(value).trim());

        if (isSti) {
          const stiInvoices = Array.isArray(row.stiInvoices) && row.stiInvoices.length
            ? row.stiInvoices : (row.expenseNo ? [row] : []);
          details.push(`STI Group: ${row.stiGroupNo || row.reference || '-'}`);
          for (const invoice of stiInvoices) {
            details.push(
              `STI: ${invoice.expenseNo || '-'}`,
              `Sales Invoice: ${invoice.salesInvoiceNo || '-'}`,
              `R1: ${invoice.r1 || '-'}`,
              `R2: ${invoice.r2 || '-'}`,
              `Original: ${money(invoice.originalAmount ?? invoice.sourceOriginalAmount ?? 0)}`,
              `Posted: ${money(invoice.postedAmount)}`,
              `Remaining: ${money(invoice.remainingAmount)}`,
            );
          }
        } else if (row.salesInvoiceNo) {
          details.push(`Sales Invoice: ${row.salesInvoiceNo}`);
        }

        if (row.approvedBy) {
          details.push(`Approved by: ${row.approvedBy}`);
        }

        const accountingDetails = (row.accountingLines || []).map(
          (line: any) =>
            `${line.accountCode} ${line.accountName} Dr ${money(line.debit)} Cr ${money(line.credit)}`,
        );

        if (accountingDetails.length) {
          details.push(`Accounting: ${accountingDetails.join(', ')}`);
        }

        return [
          dateLabel(row.transactionDate),
          row.direction === 'IN' ? 'RECEIVED' : 'PAID',
          row.reference,
          row.module,
          row.payeeOrParty,
          `${money(row.amount)} ${row.currencyCode || 'BIF'}`,
          details.join('\n'),
        ];
      });
      drawTable(detailRows, {
        headers: ['Date', 'Direction', 'Voucher / Ref.', 'Module', 'Party / Payee', 'Amount', 'Mode / Narration'],
        widths: [48, 55, 83, 72, 82, 70, 129],
      });

      drawSectionTitle('CASH BALANCE SUMMARY');
      const cashSummaryRows = [
        ['OPENING CASH BALANCE', money(r.cashSummary?.openingCashBalance), '', '', ''],
        ['NET TOTAL SALES CASH', money(r.cashSummary?.netTotalSalesCash), '', '', ''],
        ['OTHER CASH RECEIVED - CASH', money(r.otherCashReceived?.cashTotal), '', '', ''],
        ['TOTAL CASH COLLECTED', money(r.cashSummary?.totalCashCollected), '', '', ''],
        ['IBB M PLUS RECEIVED (NON-PHYSICAL CASH)', money(r.cashSummary?.totalIbbMPlusReceived), '', '', ''],
        ['CASH PAID', money(r.expenses?.cashTotal), '', '', ''],
        ['CASH AFTER EXPENSES', money(r.cashSummary?.cashAfterExpenses), '', '', ''],
      ];
      drawTable(cashSummaryRows, { boldRows: new Set([3, 6]) });

      // The reference report ends with a compact checked-by sign-off.
      ensureSpace(54);
      doc.moveDown(1.2);
      doc.font('Helvetica-Bold').fontSize(8).text('CHECKED BY', margin, doc.y, {
        width: contentWidth,
        align: 'center',
      });

      // Add footers to the existing pages only.
      // PDFKit otherwise may create a new page when text is positioned
      // close to the bottom margin, which caused blank pages in the PDF.
      const range = doc.bufferedPageRange();
      for (let page = range.start; page < range.start + range.count; page++) {
        doc.switchToPage(page);

        // Allow footer text in the reserved bottom area without triggering
        // PDFKit's automatic page-break behaviour.
        doc.page.margins.bottom = 0;

        const footerY = doc.page.height - 27;
        doc.save();
        doc.moveTo(margin, footerY - 7)
          .lineTo(pageWidth - margin, footerY - 7)
          .lineWidth(0.4)
          .stroke();

        doc.font('Helvetica')
          .fontSize(6)
          .fillColor('#555')
          .text(contacts, margin, footerY, {
            width: contentWidth - 70,
            lineBreak: false,
            height: 8,
          });

        doc.text(`Page ${page + 1} of ${range.count}`, pageWidth - margin - 66, footerY, {
          width: 66,
          align: 'right',
          lineBreak: false,
          height: 8,
        });
        doc.restore();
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
        const transactionId = entry.cashTransactionId ?? entry.cash_transaction_id;
        const ref = `${sourceType} ${sourceRef}`.trim();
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
