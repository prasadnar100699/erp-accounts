import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DocumentsRepository,
  DocumentRow,
} from '../repositories/documents.repository';
import { DocumentResponseDto } from '../dto/document-response.dto';

@Injectable()
export class DocumentsService {
  private readonly logger = new Logger(DocumentsService.name);
  private readonly tomcatBase: string;

  constructor(
    private readonly documentsRepository: DocumentsRepository,
    private readonly configService: ConfigService,
  ) {
    this.tomcatBase = (
      this.configService.get<string>('env.tomcatDocumentBaseUrl') ||
      this.configService.get<string>('TOMCAT_DOCUMENT_BASE_URL') ||
      'http://alchem.tejgroup.in:8085/uploads/alchem'
    ).replace(/\/+$/, '');
  }

  /**
   * Fetches documents linked to a commercial invoice number, proforma invoice number,
   * or direct sup_prof_inv_key / commercial_invoice_key.
   */
  async getDocuments(params: {
    transactionKey?: string;
    waitingId?: string;
    paymentId?: string;
  }): Promise<DocumentResponseDto[]> {
    const docs = await this.documentsRepository.findDocuments({
      transactionKey: params.transactionKey?.trim(),
      waitingId: params.waitingId?.trim(),
      paymentId: params.paymentId?.trim(),
    });
    if (!docs?.length) return [];

    const uniqueDocs = Array.from(
      new Map(docs.map((d) => [String(d.document_key), d])).values(),
    );
    return uniqueDocs.map((row) => this.mapToResponse(row));
  }

  private mapToResponse(row: DocumentRow): DocumentResponseDto {
    const filename = (row.document_name || 'document').trim();
    const downloadUrl = this.buildDownloadUrl(row.file_path, filename);

    return {
      document_key: row.document_key,
      document_name: filename,
      file_path: row.file_path,
      category_desc:
        row.category_desc || String(row.doc_category_key ?? '-') || '-',
      doc_desc: row.doc_desc || String(row.doc_type_key ?? '-') || '-',
      download_url: downloadUrl,
    };
  }

  private buildDownloadUrl(
    filePath: string | null | undefined,
    filename: string,
  ): string | null {
    if (!filePath) {
      return null;
    }

    this.logger.debug(`Raw file_path: ${filePath}`);

    const normalizedPath = filePath.replace(/\\/g, '/');
    const pathLower = normalizedPath.toLowerCase();
    const prefixes = [
      '/uploads/alchem/',
      'uploads/alchem/',
      '/alchem/',
      'alchem/',
    ];

    let afterBase: string | null = null;

    for (const prefix of prefixes) {
      const idx = pathLower.indexOf(prefix);
      if (idx !== -1) {
        afterBase = normalizedPath
          .slice(idx + prefix.length)
          .replace(/^\/+/, '');
        break;
      }
    }

    let rawRelPath: string;

    if (afterBase !== null) {
      const cleanedBase = afterBase
        .split('/')
        .filter((p) => p.length > 0)
        .join('/');

      const lastSegment = cleanedBase.split('/').pop() || '';
      const hasExtension = lastSegment.includes('.');

      rawRelPath = hasExtension
        ? cleanedBase
        : cleanedBase
          ? `${cleanedBase}/${filename}`
          : filename;
    } else {
      const cleaned = normalizedPath
        .split('/')
        .filter((p) => p.length > 0)
        .join('/');

      const lastSegment = cleaned.split('/').pop() || '';
      const hasExtension = lastSegment.includes('.');

      rawRelPath = hasExtension
        ? cleaned
        : cleaned
          ? `${cleaned}/${filename}`
          : filename;
    }

    const encodedRelPath = rawRelPath
      .split('/')
      .filter((segment) => segment.length > 0)
      .map((segment) => encodeURIComponent(segment))
      .join('/');

    const downloadUrl = `${this.tomcatBase}/${encodedRelPath}`;
    this.logger.debug(`Generated download_url: ${downloadUrl}`);

    return downloadUrl;
  }
}