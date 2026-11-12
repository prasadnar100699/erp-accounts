import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentsRepository, DocumentRow } from '../repositories/documents.repository';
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

  async getDocuments(transactionKey: string): Promise<DocumentResponseDto[]> {
    const docs = await this.documentsRepository.findByTransactionKey(transactionKey);

    if (!docs?.length) {
      return [];
    }

    return docs.map((row) => this.mapToResponse(row));
  }

  private mapToResponse(row: DocumentRow): DocumentResponseDto {
    const filename = (row.document_name || 'document').trim();
    const downloadUrl = this.buildDownloadUrl(row.file_path, filename);

    return {
      document_key: row.document_key,
      document_name: filename,
      file_path: row.file_path,
      category_desc: row.category_desc || String(row.doc_category_key ?? '-') || '-',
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

    const pathLower = filePath.toLowerCase().replace(/\\/g, '/');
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
        afterBase = filePath
          .slice(idx + prefix.length)
          .replace(/\\/g, '/')
          .replace(/^\/+/, '');
        break;
      }
    }

    let relPath: string;

    if (afterBase) {
      afterBase = afterBase
        .split('/')
        .filter((p) => p.length > 0)
        .join('/');

      const lastSegment = afterBase.split('/').pop() || '';
      const hasExtension = lastSegment.includes('.');

      relPath = hasExtension
        ? afterBase
        : afterBase
          ? `${afterBase.replace(/\/+$/, '')}/${filename}`
          : filename;
    } else {
      let cleaned = filePath.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');

      if (cleaned.startsWith('uploads/alchem/')) {
        cleaned = cleaned.slice('uploads/alchem/'.length);
      } else if (cleaned.startsWith('/uploads/alchem/')) {
        cleaned = cleaned.slice('/uploads/alchem/'.length);
      }

      const lastSegment = cleaned.split('/').pop() || '';
      const hasExtension = lastSegment.includes('.');

      relPath = hasExtension
        ? cleaned
        : cleaned
          ? `${cleaned.replace(/\/+$/, '')}/${filename}`
          : filename;
    }

    const downloadUrl = `${this.tomcatBase}/${relPath}`;
    this.logger.debug(`Generated download_url: ${downloadUrl}`);

    return downloadUrl;
  }
}