// src/modules/accounting/bank-slip/services/pdf.service.ts
import { Injectable, Logger, InternalServerErrorException } from '@nestjs/common';
import PDFDocument from 'pdfkit';

import { IBankSlip } from '../interfaces/bank-slip.interface';
import { SlipData } from '../interfaces/slip-data.interface';

/**
 * Printable-area margin applied to every slip page, in PDF points.
 * 36pt = 0.5in (≈12.7mm) – inside the non-printable zone of virtually all
 * office printers. Keep in sync with BaseSlip.pageMargin.
 */
export const SLIP_PAGE_MARGIN = 36;

@Injectable()
export class PdfService {
  private readonly logger = new Logger(PdfService.name);

  /** Render a bank slip template into a PDF buffer. */
  async renderSlip(template: IBankSlip, data: SlipData): Promise<Buffer> {
    return new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margins: {
          top: SLIP_PAGE_MARGIN,
          bottom: SLIP_PAGE_MARGIN,
          left: SLIP_PAGE_MARGIN,
          right: SLIP_PAGE_MARGIN,
        },
        info: { Title: `Bank Slip - ${template?.bankCode ?? ''}`, Producer: 'Alchem Accounts' },
      });
      const chunks: Buffer[] = [];

      doc.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', (err) => {
        this.logger.error(`PDF stream error: ${err?.message}`, err?.stack);
        reject(new InternalServerErrorException('Unable to generate PDF'));
      });

      try {
        template.draw(doc, data);
        doc.end();
      } catch (err: any) {
        // Log the real cause (message + stack) – the HTTP response stays generic.
        this.logger.error(
          `Render failed for template ${template?.bankCode}: ${err?.message}`,
          err?.stack,
        );
        const isProd = process.env.NODE_ENV === 'production';
        reject(
          new InternalServerErrorException(
            isProd ? 'Unable to render bank slip' : `Unable to render bank slip: ${err?.message}`,
          ),
        );
      }
    });
  }
}