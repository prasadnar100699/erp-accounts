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
}

export interface FindDocumentsParams {
  transactionKey?: string;
  waitingId?: string;
  paymentId?: string;
}

@Injectable()
export class DocumentsRepository {
  private readonly logger = new Logger(DocumentsRepository.name);

  constructor(
    @InjectDataSource() private readonly accountsDs: DataSource,
    @InjectDataSource('inventory') private readonly inventoryDs: DataSource,
    @InjectDataSource('users') private readonly usersDs: DataSource,
  ) {}

  /** Step 1 (inventory DB): resolve the sup_prof_inv_key values. */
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
              AND ci.supplier_key   = pw.supplier_key
            WHERE pw.payment_waiting_id = ?
              AND ci.sup_prof_inv_key IS NOT NULL`,
          [Number(p.waitingId)],
        ),
      );
    }

    if (p.paymentId) {
      // ap_payments lives in the accounts DB, commercial_invoice in inventory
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
      this.logger.log(`findDocuments input=${JSON.stringify(p)} sup_prof_inv_keys=${JSON.stringify(keys)}`);
      if (!keys.length) return [];

      // Step 2 (users DB): fetch documents for those keys
      const rows = (await this.usersDs.query(
        `SELECT DISTINCT
                d.document_key, d.document_name, d.file_path,
                d.doc_category_key, d.doc_type_key,
                dc.category_desc, dt.doc_desc
           FROM documents d
           LEFT JOIN document_category dc ON d.doc_category_key = dc.category_key
           LEFT JOIN document_type dt     ON d.doc_type_key = dt.doc_type_key
          WHERE d.transaction_key IN (${keys.map(() => '?').join(',')})`,
        keys,
      )) as DocumentRow[];

      this.logger.log(`findDocuments rows=${rows.length}`);
      return rows;
    } catch (error) {
      this.logger.error(
        `Failed to fetch documents ${JSON.stringify(p)}`,
        error instanceof Error ? error.stack : String(error),
      );
      throw error;
    }
  }
}