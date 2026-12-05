import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

export type ModeCategory = 'CASH' | 'BANK' | 'CHEQUE' | 'WALLET';
export type ClientKind = 'CASH' | 'CREDIT';

export interface ReceiptModeRow {
  id: number;
  code: string;
  name: string;
  category: ModeCategory;
  autoPost: boolean;
  allowCashClient: boolean;
  allowCreditClient: boolean;
  showInCashier: boolean;
  ledgerAccountId: number | null;
}

export interface ModeInput {
  bankId?: number | null;
  ledgerAccountId?: number | null;
  referenceNo?: string | null;
  bankName?: string | null;
  chequeNo?: string | null;
  chequeDate?: string | null;
}

@Injectable()
export class PaymentModeRulesService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
  ) {}

  private resolveCategory(r: any): ModeCategory {
    const code = String(r.code ?? '').trim().toUpperCase();
    const name = String(r.name ?? '').trim().toLowerCase();
    const cat = String(r.category ?? '').trim().toUpperCase();

    if (cat === 'CASH' || code === 'CASH' || /^cash$/.test(name)) return 'CASH';
    if (cat === 'CHEQUE' || /cheque|check|chq/.test(`${code} ${name}`.toLowerCase())) return 'CHEQUE';
    if (cat === 'WALLET' || /wallet|mplus|upi/.test(`${code} ${name}`.toLowerCase())) return 'WALLET';
    return 'BANK';
  }

  private mapRow(r: any): ReceiptModeRow {
    return {
      id: Number(r.id),
      code: String(r.code ?? '').toUpperCase(),
      name: String(r.name),
      category: this.resolveCategory(r),
      autoPost: Number(r.auto_post) === 1,
      allowCashClient: Number(r.allow_cash_client) === 1,
      allowCreditClient: Number(r.allow_credit_client) === 1,
      showInCashier: Number(r.show_in_cashier) === 1,
      ledgerAccountId: r.ledger_account_id != null ? Number(r.ledger_account_id) : null,
    };
  }

  /** Modes for the cashier dropdown, optionally limited to a client kind. */
  async listForCashier(kind?: ClientKind): Promise<ReceiptModeRow[]> {
    let sql = `
      SELECT id, code, name, category, auto_post, allow_cash_client, allow_credit_client, show_in_cashier, ledger_account_id
      FROM payment_mode
      WHERE is_active = 1 AND show_in_cashier = 1
    `;
    if (kind === 'CASH') {
      sql += ` AND allow_cash_client = 1`;
    } else if (kind === 'CREDIT') {
      sql += ` AND allow_credit_client = 1`;
    }
    sql += ` ORDER BY id ASC`;
    const rows = await this.ds.query(sql);
    return rows.map((r: any) => this.mapRow(r));
  }

  async getActiveMode(paymentModeId: number, requireCashierVisibility = true): Promise<ReceiptModeRow> {
    const visibilityClause = requireCashierVisibility ? ' AND show_in_cashier = 1' : '';
    const rows = await this.ds.query(
      `SELECT id, code, name, category, auto_post, allow_cash_client, allow_credit_client, show_in_cashier, ledger_account_id
       FROM payment_mode
       WHERE id = ? AND is_active = 1${visibilityClause}`,
      [paymentModeId],
    );
    if (!rows || rows.length === 0) {
      throw new NotFoundException(`Payment mode ID ${paymentModeId} is inactive or does not exist.`);
    }
    return this.mapRow(rows[0]);
  }

  assertAllowed(mode: ReceiptModeRow, clientKind: ClientKind): void {
    if (clientKind === 'CASH' && !mode.allowCashClient) {
      throw new BadRequestException(`Payment mode "${mode.name}" is not permitted for cash sales.`);
    }
    if (clientKind === 'CREDIT' && !mode.allowCreditClient) {
      throw new BadRequestException(`Payment mode "${mode.name}" is not permitted for credit client receipts.`);
    }
  }

  validateInput(mode: ReceiptModeRow, input: ModeInput): void {
    if (mode.category === 'BANK') {
      if (!input.bankId) {
        throw new BadRequestException(`Bank selection is required for ${mode.name}.`);
      }
    } else if (mode.category === 'CHEQUE') {
      if (!input.chequeNo?.trim()) {
        throw new BadRequestException('Cheque number is required.');
      }
      if (!input.chequeDate) {
        throw new BadRequestException('Cheque date is required.');
      }
      if (!input.bankName?.trim()) {
        throw new BadRequestException('Drawee bank name is required.');
      }
    } else if (mode.category === 'WALLET') {
      if (!input.referenceNo?.trim()) {
        throw new BadRequestException(`Transaction/Receipt reference is required for ${mode.name}.`);
      }
    }
  }

  async assertReferenceUnused(mode: ReceiptModeRow, referenceNo?: string | null): Promise<void> {
    if (!referenceNo?.trim()) return;
    const ref = referenceNo.trim();

    if (mode.category === 'CHEQUE') {
      const existing = await this.ds.query(
        `SELECT receipt_id FROM ar_receipts WHERE cheque_number = ? LIMIT 1`,
        [ref],
      );
      if (existing && existing.length > 0) {
        throw new ConflictException(`Cheque number "${ref}" has already been recorded.`);
      }
    } else if (mode.category === 'BANK' || mode.category === 'WALLET') {
      const existing = await this.ds.query(
        `SELECT receipt_id FROM ar_receipts WHERE bank_reference = ? LIMIT 1`,
        [ref],
      );
      if (existing && existing.length > 0) {
        throw new ConflictException(`Reference number "${ref}" has already been recorded.`);
      }
    }
  }

  
  async resolveLedgerId(
    mode: ReceiptModeRow,
    input: ModeInput,
  ): Promise<number | null> {
    // CASH uses the configured Cash ledger.
    if (mode.category === 'CASH') {
      return input.ledgerAccountId ?? mode.ledgerAccountId;
    }

    // BANK must resolve through the current bank-ledger mapping.
    if (mode.category === 'BANK' && input.bankId) {
      const bankRows = await this.ds.query(
        `
        SELECT
          blm.ledger_account_id
        FROM bank_ledger_mapping blm
        INNER JOIN chart_of_accounts coa
          ON coa.id = blm.ledger_account_id
        WHERE blm.bank_id = ?
          AND blm.is_default = 1
          AND coa.is_active = 1
        LIMIT 1
        `,
        [input.bankId],
      );

      if (bankRows?.length > 0 && bankRows[0].ledger_account_id) {
        return Number(bankRows[0].ledger_account_id);
      }

      // Do not silently use an unrelated ledger if the selected
      // bank has no valid mapping.
      throw new BadRequestException(
        `No active ledger mapping found for bank ID ${input.bankId}.`,
      );
    }

    // Other modes use their explicitly supplied or configured ledger.
    return input.ledgerAccountId ?? mode.ledgerAccountId;
  }
}