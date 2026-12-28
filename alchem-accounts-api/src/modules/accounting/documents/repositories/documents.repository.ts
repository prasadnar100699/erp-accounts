import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

export interface DocumentRow {
  document_key: string | number;
  document_name: string | null;
  file_path: string | null;
  doc_category_key: string | number | null;
  doc_type_key: string | number | null;
  category_desc: string | null;
  doc_desc: string | null;
  mime_type?: string | null;
  file_size?: string | number | null;
  created_at?: Date | string | null;
  transaction_key?: string | null;
  source?: 'LEGACY' | 'ACCOUNTS';
}

export interface FindDocumentsParams {
  transactionKey?: string;
  waitingId?: string;
  paymentId?: string;
}

export interface CreateAccountDocumentParams {
  documentName: string;
  originalName: string;
  filePath: string;
  documentCategory: string;
  docTypeKey?: number | null;
  transactionKey: string;
  beneficiaryKey?: number | null;
  rowId?: string | null;
  mimeType: string;
  fileSize: number;
  createdBy?: number | null;
}

@Injectable()
export class DocumentsRepository {
  private readonly logger = new Logger(DocumentsRepository.name);

  constructor(
    @InjectDataSource() private readonly accountsDs: DataSource,
    @InjectDataSource('inventory') private readonly inventoryDs: DataSource,
    @InjectDataSource('users') private readonly usersDs: DataSource,
  ) {}

  /** Resolve legacy Inventory document transaction keys. */
  private async resolveSupProfInvKeys(p: FindDocumentsParams): Promise<number[]> {
    const keys = new Set<number>();
    const add = (rows: Array<{ k: number | string | null }>) =>
      rows.forEach((r) => r.k != null && keys.add(Number(r.k)));

    if (p.waitingId) {
      add(
        await this.inventoryDs.query(
          `SELECT ci.sup_prof_inv_key AS k
             FROM payment_waiting_list pw
             JOIN commercial_invoice ci
               ON ci.invoice_number = pw.invoice_number
              AND ci.supplier_key = pw.supplier_key
            WHERE pw.payment_waiting_id = ?
              AND ci.sup_prof_inv_key IS NOT NULL`,
          [Number(p.waitingId)],
        ),
      );
    }

    if (p.paymentId) {
      const pay = await this.accountsDs.query(
        `SELECT invoice_number, supplier_key FROM ap_payments WHERE id = ? LIMIT 1`,
        [Number(p.paymentId)],
      );
      if (pay.length) {
        add(
          await this.inventoryDs.query(
            `SELECT sup_prof_inv_key AS k
               FROM commercial_invoice
              WHERE invoice_number = ? AND supplier_key = ?
                AND sup_prof_inv_key IS NOT NULL`,
            [pay[0].invoice_number, pay[0].supplier_key],
          ),
        );
      }
    }

    if (p.transactionKey) {
      add(
        await this.inventoryDs.query(
          `SELECT sup_prof_inv_key AS k FROM commercial_invoice
            WHERE invoice_number = ? AND sup_prof_inv_key IS NOT NULL`,
          [p.transactionKey],
        ),
      );
      add(
        await this.inventoryDs.query(
          `SELECT sup_prof_inv_key AS k FROM sup_prof_inv
            WHERE sup_prof_inv_no = ? OR custom_spfi_number = ?`,
          [p.transactionKey, p.transactionKey],
        ),
      );
    }

    return Array.from(keys);
  }

  async findDocuments(p: FindDocumentsParams): Promise<DocumentRow[]> {
    try {
      const keys = await this.resolveSupProfInvKeys(p);
      const legacyRows: DocumentRow[] = [];

      if (keys.length) {
        const rows = (await this.usersDs.query(
          `SELECT DISTINCT
                  d.document_key, d.document_name, d.file_path,
                  d.doc_category_key, d.doc_type_key,
                  dc.category_desc, dt.doc_desc,
                  NULL AS mime_type, NULL AS file_size,
                  NULL AS created_at, CAST(d.transaction_key AS CHAR) AS transaction_key,
                  'LEGACY' AS source
             FROM documents d
             LEFT JOIN document_category dc ON d.doc_category_key = dc.category_key
             LEFT JOIN document_type dt ON d.doc_type_key = dt.doc_type_key
            WHERE d.transaction_key IN (${keys.map(() => '?').join(',')})`,
          keys,
        )) as DocumentRow[];
        legacyRows.push(...rows);
      }

      // Documents uploaded by the Accounts service live in its own database.
      // The Users database remains read-only.
      const accountRows: DocumentRow[] = p.transactionKey
        ? await this.accountsDs.query(
            `SELECT
                id AS document_key,
                original_name AS document_name,
                file_path,
                NULL AS doc_category_key,
                doc_type_key,
                document_category AS category_desc,
                COALESCE(doc_type_name, CAST(doc_type_key AS CHAR), '-') AS doc_desc,
                mime_type,
                file_size,
                created_at,
                transaction_key,
                'ACCOUNTS' AS source
               FROM account_documents
              WHERE transaction_key = ?
              ORDER BY created_at DESC, id DESC`,
            [p.transactionKey],
          )
        : [];

      return [...accountRows, ...legacyRows];
    } catch (error) {
      this.logger.error(
        `Failed to fetch documents ${JSON.stringify(p)}`,
        error instanceof Error ? error.stack : String(error),
      );
      throw error;
    }
  }

  async createAccountDocument(p: CreateAccountDocumentParams): Promise<number> {
    const result = await this.accountsDs.query(
      `INSERT INTO account_documents
        (document_name, original_name, file_path, document_category,
         doc_type_key, transaction_key, beneficiary_key, row_id,
         mime_type, file_size, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
      [
        p.documentName,
        p.originalName,
        p.filePath,
        p.documentCategory,
        p.docTypeKey ?? null,
        p.transactionKey,
        p.beneficiaryKey ?? null,
        p.rowId ?? null,
        p.mimeType,
        p.fileSize,
        p.createdBy ?? null,
      ],
    );
    return Number(result.insertId);
  }

  async findAccountDocumentById(id: number): Promise<any | null> {
    const rows = await this.accountsDs.query(
      `SELECT id, original_name, file_path
         FROM account_documents
        WHERE id = ?
        LIMIT 1`,
      [id],
    );
    return rows[0] ?? null;
  }

  async deleteAccountDocument(id: number): Promise<void> {
    await this.accountsDs.query(
      `DELETE FROM account_documents WHERE id = ?`,
      [id],
    );
  }
}
