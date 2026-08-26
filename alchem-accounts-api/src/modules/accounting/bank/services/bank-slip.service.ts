import { Injectable, BadRequestException } from '@nestjs/common';
import { BankSlipFactory } from '../../bank-slip/factory/bank-slip.factory';
import { PdfService } from '../../bank-slip/services/pdf.service';

@Injectable()
export class BankSlipService {
  constructor(
    private readonly factory: BankSlipFactory,
    private readonly pdfService: PdfService,
  ) {}

  async generateDemoSlip(): Promise<Buffer> {
    return this.createPdf('Demo Bank Slip', [
      '------------------------------------BANK SLIP',
      'Company: Demo Company',
      'Account Number: 000123456',
      'Bank: Demo Bank',
      'Amount: 1,000.00',
      'Beneficiary: Demo Beneficiary',
      `Date: ${new Date().toISOString()}`,
      '------------------------------------',
    ]);
  }

  async generateBankSlip(bankCode: string): Promise<Buffer> {
    if (!bankCode) {
      throw new BadRequestException('Bank code is required');
    }

    const title = `${bankCode.toUpperCase()} Bank Slip`;
    return this.createPdf(title, [
      '------------------------------------BANK SLIP',
      `Bank Code: ${bankCode.toUpperCase()}`,
      `Generated: ${new Date().toISOString()}`,
      'This slip contains sample data only.',
      'Replace with real payment details in production.',
      '------------------------------------',
    ]);
  }

  async generateBankSlipGeneric(options: {
    bank?: string;
    templateUid?: string;
    paymentId?: number;
    emptyTemplate?: boolean;
  }): Promise<Buffer> {
    const templateKey = options.templateUid || options.bank;
    if (!templateKey) {
      throw new BadRequestException("Either 'bank' or 'template_uid' parameter is required");
    }
    const template = this.factory.getTemplate(templateKey);
    const data = options.emptyTemplate ? template.getEmptyData() : template.getDefaultData();
    return this.pdfService.renderSlip(template, data);
  }

  private async createPdf(title: string, lines: string[]): Promise<Buffer> {
    const mod = await import('pdfkit');
    const PDFDocument = (mod as any).default ?? mod;

    const doc = new PDFDocument({ size: 'A4' });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
    const resultPromise = new Promise<Buffer>((resolve) =>
      doc.on('end', () => resolve(Buffer.concat(chunks))),
    );

    doc.fontSize(14).text(title, { align: 'center' });
    doc.moveDown();
    lines.forEach((line) => doc.fontSize(11).text(line));
    doc.end();

    return resultPromise;
  }
}
