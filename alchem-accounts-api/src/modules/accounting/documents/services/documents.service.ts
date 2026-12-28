import { BadGatewayException, BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import type { Express } from 'express';
import { UploadDocumentDto } from '../dto/upload-document.dto';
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
   * Forwards an authenticated upload from Accounts to the existing Java Document API.
   * The Java service owns physical storage and writes metadata to alchem_user_service.documents.
   */
  async uploadDocumentToTomcat(
    dto: UploadDocumentDto,
    file: Express.Multer.File,
    incomingAuthorization?: string,
  ): Promise<Record<string, unknown>> {
    const uploadUrl = this.configService.get<string>('JAVA_DOCUMENT_UPLOAD_URL');
    if (!uploadUrl) {
      throw new ServiceUnavailableException(
        'JAVA_DOCUMENT_UPLOAD_URL is not configured on the Accounts API server.',
      );
    }

    if (!file?.buffer?.length) {
      throw new ServiceUnavailableException('The uploaded file buffer is unavailable.');
    }

    // Strip any client-supplied directory components before forwarding the filename.
    const safeFilename = (file.originalname || 'document').replace(/\\/g, '/').split('/').pop() || 'document';
    const documentRequest = {
      documentCategory: dto.documentCategory,
      ...(dto.docTypeKey !== undefined ? { docTypeKey: dto.docTypeKey } : {}),
      ...(dto.transactionKey !== undefined ? { transactionKey: dto.transactionKey } : {}),
      ...(dto.beneficiaryKey !== undefined ? { beneficiaryKey: dto.beneficiaryKey } : {}),
      ...(dto.rowId !== undefined ? { rowId: dto.rowId } : {}),
    };

    const form = new FormData();
    // Existing Java /document/upload-doc endpoint expects this exact field as JSON text.
    form.append('documentRequest', JSON.stringify(documentRequest));
    form.append(
      'document',
      new Blob([new Uint8Array(file.buffer)], {
        type: file.mimetype || 'application/octet-stream',
      }),
      safeFilename,
    );

    const serviceToken = this.configService.get<string>('JAVA_DOCUMENT_API_TOKEN');
    const authorization = serviceToken
      ? `Bearer ${serviceToken}`
      : incomingAuthorization;
    const headers: Record<string, string> = {};
    if (authorization) headers.Authorization = authorization;

    const timeoutMs = Number(
      this.configService.get<string>('JAVA_DOCUMENT_API_TIMEOUT_MS') || 30000,
    );

    try {
      const response = await axios.post(uploadUrl, form, {
        headers,
        timeout: timeoutMs,
        maxBodyLength: Infinity,
        maxContentLength: Infinity,
      });

      return {
        success: true,
        message: 'Document uploaded to Tomcat successfully.',
        java_response: response.data,
      };
    } catch (error: unknown) {
      if (axios.isAxiosError(error)) {
        const status = error.response?.status;
        const responseBody = error.response?.data;
        this.logger.error(
          `Java document upload failed. status=${status ?? 'no-response'} url=${uploadUrl}`,
          error.stack,
        );
        if (status && status >= 400 && status < 500) {
          throw new BadRequestException(
            responseBody || 'Java Document API rejected the upload.',
          );
        }
        throw new BadGatewayException(
          responseBody || 'Could not upload the document to the Java/Tomcat server.',
        );
      }
      this.logger.error('Unexpected Java document upload error', error instanceof Error ? error.stack : String(error));
      throw new BadGatewayException('Could not upload the document to the Java/Tomcat server.');
    }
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