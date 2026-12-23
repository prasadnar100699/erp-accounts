// src/modules/accounting/payables/repositories/agent-payment.repository.ts
import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, QueryRunner } from 'typeorm';

@Injectable()
export class AgentPaymentRepository {
  private readonly inventoryDb = process.env.INVENTORY_DB_NAME;
  private readonly userDb = process.env.USER_DB_NAME;

  constructor(
    @InjectDataSource()
    private readonly accountsDataSource: DataSource,

    @InjectDataSource('inventory')
    private readonly inventoryDataSource: DataSource,
  ) {}

  async findAccountingPreview(): Promise<any[]> {
    return this.accountsDataSource.query(`
      SELECT
          aml.sequence, aml.entry_type, aml.account_id, aml.is_dynamic,
          aml.dynamic_source, aml.description, coa.code, coa.name
      FROM accounting_event_mapping_line aml
      INNER JOIN accounting_event ae ON ae.id = aml.event_id
      LEFT JOIN chart_of_accounts coa ON coa.id = aml.account_id
      WHERE ae.event_code = 'AGENT_PAYMENT'
        AND aml.is_active = 1
      ORDER BY aml.sequence
    `);
  }

  async findPaymentWaitingById(paymentWaitingId: number) {
    const sql = `
      SELECT * FROM ${this.inventoryDb}.payment_waiting_list
      WHERE payment_waiting_id = ? AND against_type = 'AGENT_INVOICE'
      LIMIT 1
    `;
    const rows = await this.inventoryDataSource.query(sql, [paymentWaitingId]);
    return rows[0] ?? null;
  }

  async findExistingPayment(paymentWaitingId: number) {
    const rows = await this.accountsDataSource.query(
      `SELECT * FROM agent_payments WHERE payment_waiting_id = ? AND COALESCE(payment_status, '') NOT IN ('PAID','REJECTED','CANCELLED','VOID') ORDER BY id DESC LIMIT 1`,
      [paymentWaitingId],
    );
    return rows[0] ?? null;
  }

  async findAgentName(agentKey: number): Promise<string | null> {
    const rows = await this.inventoryDataSource.query(
      `SELECT name FROM ${this.inventoryDb}.supporting_accounts WHERE supporting_accounts_key = ? LIMIT 1`,
      [agentKey],
    );
    return rows?.[0]?.name ?? null;
  }

  async findCurrencyCode(agentKey: number) {
    const sql = `
      SELECT COALESCE(cm.currency_code, 'BIF') AS currency_code
      FROM ${this.inventoryDb}.supporting_accounts sa
      LEFT JOIN ${this.userDb}.currency_master cm ON cm.currency_key = sa.currency_key
      WHERE sa.supporting_accounts_key = ?
      LIMIT 1
    `;
    const rows = await this.inventoryDataSource.query(sql, [agentKey]);
    return rows[0]?.currency_code ?? 'BIF';
  }

  /** Runs inside the caller's QueryRunner transaction. */
  async createPayment(payment: any, queryRunner: QueryRunner): Promise<number> {
    const result = await queryRunner.manager.query(
      `
      INSERT INTO agent_payments
      (payment_waiting_id, agent_key, company_key, invoice_number, invoice_date,
       amount, payment_mode, ledger_account_id, bank_id, reference_no, narration,
      fiscal_period_id, currency_code, exchange_rate, local_currency, local_amount,
      payment_status, created_by, is_posted)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      `,
      [
        payment.payment_waiting_id,
        payment.agent_key,
        payment.company_key,
        payment.invoice_number,
        payment.invoice_date,
        payment.amount,
        payment.payment_mode,
        payment.ledger_account_id,
        payment.bank_id ?? null,
        payment.reference_no ?? null,
        payment.narration ?? null,
        payment.fiscal_period_id,
        payment.currency_code,
        payment.exchange_rate,
        payment.local_currency ?? null,
        payment.local_amount ?? null,
        payment.payment_status,
        payment.created_by,
        payment.is_posted,
      ],
    );
    return result.insertId;
  }

  async findPayments() {
    return this.accountsDataSource.query(
      `SELECT p.*, w.bank_status, w.ovp_sent, w.ovp_sent_date, w.ovp_reference_no, w.ovp_document_path, w.ovp_document_name, w.ovp_remarks FROM agent_payments p LEFT JOIN agent_payment_workflow w ON w.payment_id = p.id ORDER BY p.id DESC`,
    );
  }

  async findPaymentById(paymentId: number) {
    const rows = await this.accountsDataSource.query(
      `SELECT * FROM agent_payments WHERE id = ? LIMIT 1`,
      [paymentId],
    );
    return rows[0] ?? null;
  }

  async findPaymentByWaitingId(paymentWaitingId: number) {
    const rows = await this.accountsDataSource.query(
      `SELECT * FROM agent_payments WHERE payment_waiting_id = ? AND COALESCE(payment_status, '') NOT IN ('PAID','REJECTED','CANCELLED','VOID') ORDER BY id DESC LIMIT 1`,
      [paymentWaitingId],
    );
    return rows[0] ?? null;
  }


  /** Record the agent payment OVP workflow separately from the payment ledger row. */
  async markOvpSent(
    paymentId: number,
    data: { sentDate: string; referenceNumber?: string | null; remarks?: string | null; documentPath?: string | null; documentName?: string | null; userId: number },
  ) {
    const existing = await this.accountsDataSource.query(
      `SELECT bank_status, ovp_sent_date FROM agent_payment_workflow WHERE payment_id = ? LIMIT 1`,
      [paymentId],
    );
    const current = existing[0];
    if (current?.bank_status && !['PENDING', 'OVP_SENT', 'BANK_REJECTED'].includes(String(current.bank_status))) {
      throw new BadRequestException(`OVP cannot be recorded while bank status is ${current.bank_status}.`);
    }
    if (
      current?.ovp_sent_date &&
      String(current.ovp_sent_date).slice(0, 10) !== data.sentDate &&
      String(current.bank_status) !== 'BANK_REJECTED'
    ) {
      throw new BadRequestException('OVP sent date cannot be changed unless the previous bank submission was rejected.');
    }

    await this.accountsDataSource.transaction(async (manager) => {
      await manager.query(
        `INSERT INTO agent_payment_workflow
          (payment_id, bank_status, ovp_sent, ovp_sent_date, ovp_reference_no, ovp_document_path, ovp_document_name, ovp_remarks, ovp_updated_by, ovp_updated_at)
         VALUES (?, 'OVP_SENT', 1, ?, ?, ?, ?, ?, ?, NOW())
         ON DUPLICATE KEY UPDATE
          ovp_sent_date = IF(bank_status = 'BANK_REJECTED', VALUES(ovp_sent_date), COALESCE(ovp_sent_date, VALUES(ovp_sent_date))),
          bank_status = 'OVP_SENT', ovp_sent = 1,
          ovp_reference_no = COALESCE(VALUES(ovp_reference_no), ovp_reference_no),
          ovp_document_path = COALESCE(VALUES(ovp_document_path), ovp_document_path),
          ovp_document_name = COALESCE(VALUES(ovp_document_name), ovp_document_name),
          ovp_remarks = VALUES(ovp_remarks), ovp_updated_by = VALUES(ovp_updated_by), ovp_updated_at = NOW()`,
        [paymentId, data.sentDate, data.referenceNumber ?? null, data.documentPath ?? null, data.documentName ?? null, data.remarks ?? null, data.userId],
      );
      await manager.query(`UPDATE agent_payments SET payment_status = 'OVP_SENT', updated_at = NOW() WHERE id = ?`, [paymentId]);
      await manager.query(
        `INSERT INTO agent_payment_workflow_audit (payment_id, action, new_status, reference_no, sent_date, remarks, document_name, performed_by, performed_at)
         VALUES (?, 'OVP_MARKED_SENT', 'OVP_SENT', ?, ?, ?, ?, ?, NOW())`,
        [paymentId, data.referenceNumber ?? null, data.sentDate, data.remarks ?? null, data.documentName ?? null, data.userId],
      );
    });
  }

  async saveSwiftCopy(
    paymentId: number,
    paymentWaitingId: number,
    data: {
      storagePath: string;
      originalName?: string | null;
      mimeType?: string | null;
      fileSize?: number | null;
      uploadedBy: number;
    },
  ): Promise<{ id: number; uploadedAt: Date; versionNo: number }> {
    return this.accountsDataSource.transaction(async (manager) => {
      const rows = await manager.query(
        `SELECT COALESCE(MAX(version_no), 0) AS max_version
           FROM agent_payment_swift_document
          WHERE payment_id = ?`,
        [paymentId],
      );
      const versionNo = Number(rows?.[0]?.max_version ?? 0) + 1;
      await manager.query(
        `UPDATE agent_payment_swift_document
            SET is_current = 0
          WHERE payment_id = ? AND is_current = 1`,
        [paymentId],
      );
      const uploadedAt = new Date();
      const result = await manager.query(
        `INSERT INTO agent_payment_swift_document
          (payment_id, payment_waiting_id, version_no, storage_path,
           original_name, mime_type, file_size, uploaded_by, uploaded_at, is_current)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        [
          paymentId,
          paymentWaitingId,
          versionNo,
          data.storagePath,
          data.originalName ?? null,
          data.mimeType ?? null,
          data.fileSize ?? null,
          data.uploadedBy,
          uploadedAt,
        ],
      );
      return { id: Number(result.insertId), uploadedAt, versionNo };
    });
  }

  async findJournalLines(journalEntryId: number) {
    return this.accountsDataSource.query(
      `
      SELECT coa.code, coa.name, jl.debit, jl.credit, jl.line_description
      FROM journal_lines jl
      INNER JOIN chart_of_accounts coa ON coa.id = jl.account_id
      WHERE jl.journal_id = ?
      ORDER BY jl.id
      `,
      [journalEntryId],
    );
  }

  async updateJournalEntryId(
    paymentId: number,
    journalEntryId: number,
    queryRunner: QueryRunner,
  ) {
    await queryRunner.manager.query(
      `UPDATE agent_payments SET journal_entry_id = ? WHERE id = ?`,
      [journalEntryId, paymentId],
    );
  }

  async updateApInvoiceState(
    paymentWaitingId: number,
    queryRunner: QueryRunner,
  ) {
    await queryRunner.manager.query(
      `
      UPDATE ap_invoice_state
      SET status = 'PAYMENT_CREATED', updated_at = NOW()
      WHERE source_invoice_id = ?
      `,
      [paymentWaitingId],
    );
  }

  /** Synchronize the Inventory waiting-list row for an AGENT_INVOICE. */
  async updatePaymentWaitingList(
    paymentWaitingId: number,
    data: {
      paymentStatus: string;
      status?: string;
      bankKey?: number | null;
      sentToBank?: string | null;
      sentToBankDate?: string | Date | null;
      paymentDate?: string | Date | null;
      reason?: string | null;
      remark?: string | null;
      swiftCopyId?: string | null;
      swiftCopyUpdatedDate?: string | Date | null;
    },
  ): Promise<void> {
    const fields: string[] = [
      'payment_status = ?',
      'status = ?',
      'updated_at = NOW()',
    ];
    const values: any[] = [data.paymentStatus, data.status ?? data.paymentStatus];

    if (data.bankKey !== undefined) { fields.push('bank_key = ?'); values.push(data.bankKey); }
    if (data.sentToBank !== undefined) { fields.push('sent_to_bank = ?'); values.push(data.sentToBank); }
    // These are event timestamps, not user-entered calendar dates. Use MySQL
    // NOW() so the stored value follows the configured Asia/Kolkata session TZ.
    if (data.sentToBankDate !== undefined) { fields.push('sent_to_bank_date = NOW()'); }
    if (data.paymentDate !== undefined) { fields.push('payment_date = NOW()'); }
    if (data.reason !== undefined) { fields.push('reason = ?'); values.push(data.reason); }
    if (data.remark !== undefined) { fields.push('remark = ?'); values.push(data.remark); }
    if (data.swiftCopyId !== undefined) { fields.push('swift_copy_id = ?'); values.push(data.swiftCopyId); }
    if (data.swiftCopyUpdatedDate !== undefined) { fields.push('swift_copy_updated_date = NOW()'); }
    values.push(paymentWaitingId);

    const result = await this.inventoryDataSource.query(
      `UPDATE ${this.inventoryDb}.payment_waiting_list
       SET ${fields.join(', ')}
       WHERE payment_waiting_id = ? AND against_type = 'AGENT_INVOICE'`,
      values,
    );
    if (result && typeof result.affectedRows === 'number' && result.affectedRows !== 1) {
      throw new Error(`Expected to update one AGENT_INVOICE waiting row ${paymentWaitingId}; affected ${result.affectedRows}.`);
    }
  }

  async updatePaymentWaitingStatus(paymentWaitingId: number, status: string) {
    return this.updatePaymentWaitingList(paymentWaitingId, { paymentStatus: status, status });
  }

  /** Create the workflow row and immutable initial audit entry. */
  async initializeAgentPaymentWorkflow(paymentId: number, userId: number, queryRunner?: QueryRunner): Promise<void> {
    const runner = queryRunner ? queryRunner.manager : this.accountsDataSource;
    await runner.query(
      `INSERT INTO agent_payment_workflow (payment_id, bank_status, ovp_sent)
       VALUES (?, 'PENDING', 0)
       ON DUPLICATE KEY UPDATE payment_id = VALUES(payment_id)`,
      [paymentId],
    );
    await runner.query(
      `INSERT INTO agent_payment_workflow_audit (payment_id, action, new_status, performed_by, performed_at)
       VALUES (?, 'PAYMENT_CREATED', 'PAYMENT_CREATED', ?, NOW())`,
      [paymentId, userId],
    );
  }

  /** Append one action to the agent payment audit history. */
  async recordWorkflowAudit(
    paymentId: number,
    data: { action: string; newStatus?: string | null; referenceNo?: string | null; sentDate?: string | null; remarks?: string | null; documentName?: string | null; performedBy: number },
    queryRunner?: QueryRunner,
  ): Promise<void> {
    const runner = queryRunner ? queryRunner.manager : this.accountsDataSource;
    await runner.query(
      `INSERT INTO agent_payment_workflow_audit
       (payment_id, action, new_status, reference_no, sent_date, remarks, document_name, performed_by, performed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
      [paymentId, data.action, data.newStatus ?? null, data.referenceNo ?? null, data.sentDate ?? null, data.remarks ?? null, data.documentName ?? null, data.performedBy],
    );
  }

  /** Reject a bank submission while preserving the complete audit trail. */
  async rejectBankSentPayment(paymentId: number, reason: string, userId: number): Promise<void> {
    await this.accountsDataSource.transaction(async (manager) => {
      const rows = await manager.query(`SELECT id FROM agent_payments WHERE id = ? FOR UPDATE`, [paymentId]);
      if (!rows?.length) throw new Error(`Agent payment ${paymentId} was not found.`);
      await manager.query(
        `UPDATE agent_payment_workflow
         SET bank_status = 'BANK_REJECTED', ovp_sent = 0,
             ovp_remarks = ?, ovp_updated_by = ?, ovp_updated_at = NOW()
         WHERE payment_id = ?`,
        [reason, userId, paymentId],
      );
      await manager.query(
        `UPDATE agent_payments SET payment_status = 'BANK_REJECTED', updated_at = NOW() WHERE id = ?`,
        [paymentId],
      );
      await manager.query(
        `INSERT INTO agent_payment_workflow_audit
         (payment_id, action, new_status, remarks, performed_by, performed_at)
         VALUES (?, 'BANK_REJECTED', 'BANK_REJECTED', ?, ?, NOW())`,
        [paymentId, reason, userId],
      );
    });
  }

  async saveBankSlip(paymentId: number, path: string) {
    await this.accountsDataSource.query(
      `
      UPDATE agent_payments
      SET bank_slip_path = ?, payment_status = 'BANK_SLIP_GENERATED', updated_at = NOW()
      WHERE id = ?
      `,
      [path, paymentId],
    );
  }

  async findAgentBankDetails(agentKey: number) {
    const columnCheck = await this.inventoryDataSource.query(
      `
      SELECT COLUMN_NAME
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = ?
        AND TABLE_NAME = 'supporting_accounts'
        AND COLUMN_NAME IN (
          'name', 'address', 'account_number', 'account_no',
          'bank_account_number', 'swift_code', 'iban_code', 'bank_name'
        )
      `,
      [this.inventoryDb],
    );

    const availableColumns = new Set(
      columnCheck.map((row: any) => row.COLUMN_NAME),
    );

    const selectParts: string[] = [];

    if (availableColumns.has('name')) selectParts.push('name');
    if (availableColumns.has('address')) selectParts.push('address');
    if (availableColumns.has('bank_name')) selectParts.push('bank_name');
    if (availableColumns.has('swift_code')) selectParts.push('swift_code');
    if (availableColumns.has('iban_code')) selectParts.push('iban_code');

    if (availableColumns.has('account_number')) {
      selectParts.push('account_number');
    } else if (availableColumns.has('account_no')) {
      selectParts.push('account_no AS account_number');
    } else if (availableColumns.has('bank_account_number')) {
      selectParts.push('bank_account_number AS account_number');
    }

    if (selectParts.length === 0) {
      return null;
    }

    const sql = `
      SELECT ${selectParts.join(', ')}
      FROM ${this.inventoryDb}.supporting_accounts
      WHERE supporting_accounts_key = ?
      LIMIT 1
    `;

    const rows = await this.inventoryDataSource.query(sql, [agentKey]);
    return rows[0] ?? null;
  }

  async findCompanyBankAccount(bankId: number) {
    const rows = await this.accountsDataSource.query(
      `
      SELECT bank_name, account_number, company_name, company_address
      FROM company_bank_accounts
      WHERE id = ?
      LIMIT 1
      `,
      [bankId],
    );
    return rows[0] ?? null;
  }

  async updateConfirmedPayment(
    data: {
      paymentId: number;
      utrNo: string;
      transactionNo: string;
      transactionDate: Date;
      proofPath: string;
      remarks: string;
      userId: number;
      localCurrency: string;
      localAmount: number;
      exchangeRate: number;
    },
    queryRunner?: QueryRunner,
  ) {
    const runner = queryRunner ? queryRunner.manager : this.accountsDataSource;
    await runner.query(
      `
      UPDATE agent_payments
      SET utr_no = ?, transaction_no = ?, transaction_date = ?, payment_proof_path = ?,
          payment_confirmed_by = ?, payment_confirmed_at = NOW(), payment_remarks = ?,
          local_currency = ?, local_amount = ?, exchange_rate = ?, payment_status = 'PAID', updated_at = NOW()
      WHERE id = ?
      `,
      [
        data.utrNo,
        data.transactionNo,
        data.transactionDate,
        data.proofPath,
        data.userId,
        data.remarks,
        data.localCurrency,
        data.localAmount,
        data.exchangeRate,
        data.paymentId,
      ],
    );
  }

  async findPaymentsFiltered(paymentWaitingId?: number) {
    if (paymentWaitingId) {
      return this.accountsDataSource.query(
        `SELECT p.*, w.bank_status, w.ovp_sent, w.ovp_sent_date, w.ovp_reference_no, w.ovp_document_path, w.ovp_document_name, w.ovp_remarks FROM agent_payments p LEFT JOIN agent_payment_workflow w ON w.payment_id = p.id WHERE p.payment_waiting_id = ? ORDER BY p.id DESC`,
        [paymentWaitingId],
      );
    }
    return this.accountsDataSource.query(
      `SELECT p.*, w.bank_status, w.ovp_sent, w.ovp_sent_date, w.ovp_reference_no, w.ovp_document_path, w.ovp_document_name, w.ovp_remarks FROM agent_payments p LEFT JOIN agent_payment_workflow w ON w.payment_id = p.id ORDER BY p.id DESC`,
    );
  }

  async finalizePosting(
    paymentId: number,
    journalEntryId: number,
    voucherNumber: string,
    queryRunner: QueryRunner,
  ) {
    await queryRunner.manager.query(
      `
      UPDATE agent_payments
      SET journal_entry_id = ?, voucher_number = ?, is_posted = 1, payment_status = 'PAID'
      WHERE id = ?
      `,
      [journalEntryId, voucherNumber, paymentId],
    );
  }
}
