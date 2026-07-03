// src/modules/accounting/bank-slip/services/pdf.service.ts

import {
  Injectable,
  Logger,
  InternalServerErrorException,
} from '@nestjs/common';

import PDFDocument from 'pdfkit';

import { IBankSlip } from '../interfaces/bank-slip.interface';
import { SlipData } from '../interfaces/slip-data.interface';

@Injectable()
export class PdfService {
  private readonly logger = new Logger(PdfService.name);

  /**
   * Render a bank slip template into a PDF buffer.
   */
  async renderSlip(
    template: IBankSlip,
    data: SlipData,
  ): Promise<Buffer> {
    return new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margin: 0,
      });

      const chunks: Buffer[] = [];

      doc.on('data', (chunk: Buffer) => {
        chunks.push(Buffer.from(chunk));
      });

      doc.on('end', () => {
        resolve(Buffer.concat(chunks));
      });

      doc.on('error', (err) => {
        this.logger.error('PDF generation failed', err);
        reject(
          new InternalServerErrorException(
            'Unable to generate PDF',
          ),
        );
      });

      try {
        template.draw(doc, data);
        doc.end();
      } catch (err) {
        this.logger.error(err);

        reject(
          new InternalServerErrorException(
            'Unable to render bank slip',
          ),
        );
      }
    });
  }
}