import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';

export interface DocumentRow {
  document_key: string | number;
  document_name: string | null;
  file_path: string | null;
  doc_category_key: string | number | null;
  doc_type_key: string | number | null;
  category_desc: string | null;
  doc_desc: string | null;
}

@Injectable()
export class DocumentsRepository {
  private readonly logger = new Logger(DocumentsRepository.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly configService: ConfigService,
  ) {}

  async findByTransactionKey(transactionKey: string): Promise<DocumentRow[]> {
    // Prefer typed env config, fallback to process.env style
    const userDbName =
      this.configService.get<string>('env.userDbName') ||
      this.configService.get<string>('USER_DB_NAME') ||
      'alchem_user_service';

    const sql = `
      SELECT
        d.document_key,
        d.document_name,
        d.file_path,
        d.doc_category_key,
        d.doc_type_key,
        dc.category_desc,
        dt.doc_desc
      FROM \`${userDbName}\`.documents d
      LEFT JOIN \`${userDbName}\`.document_category dc
        ON d.doc_category_key = dc.category_key
      LEFT JOIN \`${userDbName}\`.document_type dt
        ON d.doc_type_key = dt.doc_type_key
      WHERE d.transaction_key = ?
    `;

    try {
      const rows = await this.dataSource.query(sql, [transactionKey]);
      return rows as DocumentRow[];
    } catch (error) {
      this.logger.error(
        `Failed to fetch documents for transaction_key=${transactionKey}`,
        error instanceof Error ? error.stack : String(error),
      );
      throw error;
    }
  }
}