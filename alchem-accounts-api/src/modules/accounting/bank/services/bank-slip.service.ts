import { Injectable, BadRequestException } from '@nestjs/common';

@Injectable()
export class BankSlipService {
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
    const bank = options.templateUid ? 'bcb' : options.bank;
    if (!bank) {
      throw new BadRequestException("Either 'bank' or 'template_uid' parameter is required");
    }

    const lines = [
      '------------------------------------BANK SLIP',
      `Bank Code: ${bank.toUpperCase()}`,
      `Template UID: ${options.templateUid ?? 'default'}`,
    ];

    if (options.emptyTemplate) {
      lines.push('This is an empty template preview.');
    } else {
      lines.push('This is a sample bank slip with default data.');
    }

    if (options.paymentId) {
      lines.push(`Payment ID: ${options.paymentId}`);
    }

    lines.push(`Generated: ${new Date().toISOString()}`);
    lines.push('------------------------------------');

    return this.createPdf(`${bank.toUpperCase()} Bank Slip`, lines);
  }

  private async createPdf(title: string, lines: string[]): Promise<Buffer> {
    const mod = await import('pdfkit');
    const PDFDocument = (mod as any).default ?? mod;

    const doc = new PDFDocument({ size: 'A4' });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
    const resultPromise = new Promise<Buffer>((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))));

    doc.fontSize(14).text(title, { align: 'center' });
    doc.moveDown();
    lines.forEach((line) => doc.fontSize(11).text(line));
    doc.end();

    return resultPromise;
  }
}
