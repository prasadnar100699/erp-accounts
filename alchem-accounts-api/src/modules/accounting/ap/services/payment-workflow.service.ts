import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { randomUUID } from 'crypto';
import { extname } from 'path';

import { ApPayment } from '../../entities/ap-payment.entity';
import { ApPaymentWorkflow } from '../../entities/ap-payment-workflow.entity';
import { ApPaymentWorkflowRepository } from '../repositories/ap-payment-workflow.repository';
import { ApAuditRepository } from '../repositories/ap-audit.repository';
import { BankStatus, canTransition } from '../enums/bank-status.enum';
import { UpdateOvpDto } from '../dto/update-ovp.dto';
import { CorrectOvpDto } from '../dto/correct-ovp.dto';
import { UpdateBankStatusDto } from '../dto/update-bank-status.dto';
import { RejectPaymentDto } from '../dto/reject-payment.dto';
import { PaymentRejectionType } from '../enums/payment-rejection-type.enum';
import { ApSwiftDocumentRepository } from '../repositories/ap-swift-document.repository';
import { getBusinessToday } from '../../../../common/date/business-date.util';
import { formatDatabaseDateOnly } from '../../../../common/date/date-only.util';

@Injectable()
export class PaymentWorkflowService {
  private readonly logger = new Logger(PaymentWorkflowService.name);

  constructor(
    private readonly dataSource: DataSource, // default (accounts)
    @InjectDataSource('inventory')
    private readonly inventoryDs: DataSource,
    @InjectDataSource('users')
    private readonly userDataSource: DataSource,
    private readonly workflowRepo: ApPaymentWorkflowRepository,
    private readonly swiftRepo: ApSwiftDocumentRepository,
    private readonly auditRepo: ApAuditRepository,
  ) {}

  // ───────────── OVP ─────────────

  async markOvpSent(
    paymentId: number,
    dto: UpdateOvpDto,
    user: any,
    document?: { path: string; name: string },
  ) {
    this.assertNotFuture(dto.sent_date);
    const uid = await this.uid(user);

    const wf = await this.inTx(async (m) => {
      const { payment, wf } = await this.lock(paymentId, m);
      const current = wf.bank_status as BankStatus;
      const first = current === BankStatus.PENDING;

      if (current !== BankStatus.PENDING && current !== BankStatus.OVP_SENT) {
        throw new ConflictException(`OVP cannot be recorded while bank status is ${current}.`);
      }
      if (current === BankStatus.OVP_SENT && dto.sent_date !== this.fmtDate(wf.ovp_sent_date)) {
        throw new ConflictException('OVP sent date cannot be changed once recorded. Use the authorized OVP correction.');
      }

      const before = { ref: wf.ovp_reference_no, date: wf.ovp_sent_date };
      wf.bank_status = BankStatus.OVP_SENT;
      wf.ovp_sent = 1;
      wf.ovp_sent_date = wf.ovp_sent_date ?? dto.sent_date;
      wf.ovp_reference_no = dto.reference_number ?? wf.ovp_reference_no ?? null;
      if (document) {
        wf.ovp_document_path = document.path;
        wf.ovp_document_name = document.name;
      }
      wf.ovp_updated_by = uid;
      wf.ovp_updated_at = new Date();
      await this.workflowRepo.save(wf, m);

      payment.payment_status = 'OVP_SENT';
      await m.getRepository(ApPayment).save(payment);

      await this.auditRepo.logEvent(
        {
          paymentId,
          sourceWaitingId: payment.source_payment_waiting_id,
          action: first ? 'OVP_MARKED_SENT' : 'OVP_UPDATED',
          oldStatus: current,
          newStatus: BankStatus.OVP_SENT,
          oldValue: JSON.stringify(before),
          newValue: JSON.stringify({ ref: wf.ovp_reference_no, date: wf.ovp_sent_date }),
          remarks: dto.remarks,
          performedBy: uid,
        },
        m,
      );
      if (document) {
        await this.auditRepo.logEvent(
          { paymentId, sourceWaitingId: payment.source_payment_waiting_id, action: 'OVP_DOCUMENT_UPLOADED', newValue: document.name, performedBy: uid },
          m,
        );
      }
      return wf;
    });

    await this.project(wf);
    return this.view(wf);
  }

  /** Authorized reset of OVP-sent. Blocked once SWIFT exists or the bank accepted. */
  async correctOvp(paymentId: number, dto: CorrectOvpDto, user: any) {
    this.assertCorrector(user);
    const uid = await this.uid(user);

    const wf = await this.inTx(async (m) => {
      const { payment, wf } = await this.lock(paymentId, m);
      if (!wf.ovp_sent) throw new ConflictException('OVP is not marked as sent.');
      if (wf.bank_status === BankStatus.ACCEPTED) {
        throw new ConflictException('OVP cannot be corrected after the bank accepted the transfer.');
      }
      if (await this.swiftRepo.findCurrent(paymentId, m)) {
        throw new ConflictException('OVP cannot be corrected after a SWIFT document was uploaded.');
      }
      const old = { status: wf.bank_status, sent: wf.ovp_sent, date: wf.ovp_sent_date, ref: wf.ovp_reference_no };

      wf.ovp_sent = 0;
      wf.ovp_sent_date = null;
      wf.ovp_reference_no = null;
      wf.bank_status = BankStatus.PENDING;
      wf.ovp_updated_by = uid;
      wf.ovp_updated_at = new Date();
      await this.workflowRepo.save(wf, m);

      payment.payment_status = 'BANK_SLIP_CREATED';
      await m.getRepository(ApPayment).save(payment);

      await this.auditRepo.logEvent(
        {
          paymentId,
          sourceWaitingId: payment.source_payment_waiting_id,
          action: 'OVP_STATUS_CORRECTED',
          oldStatus: String(old.status),
          newStatus: BankStatus.PENDING,
          oldValue: JSON.stringify(old),
          newValue: JSON.stringify({ sent: 0 }),
          reason: dto.reason,
          performedBy: uid,
        },
        m,
      );
      return wf;
    });

    await this.project(wf);
    return this.view(wf);
  }

  // ───────────── Bank status ─────────────

  async updateBankStatus(paymentId: number, dto: UpdateBankStatusDto, user: any) {
    const to = dto.status;
    if (to === BankStatus.OVP_SENT) throw new BadRequestException('Use PATCH /ovp to record OVP sent.');
    if (to === BankStatus.REJECTED_FROM_BANK) throw new BadRequestException('Use PATCH /payments/:paymentId/reject to record a bank rejection.');
    const uid = await this.uid(user);

    const wf = await this.inTx(async (m) => {
      const { payment, wf } = await this.lock(paymentId, m);
      const from = wf.bank_status as BankStatus;

      if (!canTransition(from, to)) {
        throw new BadRequestException(`Invalid bank status transition ${from} -> ${to}.`);
      }
      if (from === BankStatus.REJECTED_FROM_BANK && to === BankStatus.PENDING) {
        this.assertCorrector(user);
        if (!dto.reason?.trim()) throw new BadRequestException('A reason is required to retry after a bank rejection.');
      }

      wf.bank_status = to;
      wf.bank_remarks = dto.remarks ?? wf.bank_remarks ?? null;
      await this.workflowRepo.save(wf, m);

      await this.auditRepo.logEvent(
        {
          paymentId,
          sourceWaitingId: payment.source_payment_waiting_id,
          action: 'BANK_STATUS_CHANGED',
          oldStatus: from,
          newStatus: to,
          reason: dto.reason,
          remarks: dto.remarks,
          performedBy: uid,
        },
        m,
      );
      return wf;
    });

    await this.project(wf);
    return this.view(wf);
  }

  // ───────────── Payment rejection ─────────────

  async rejectPayment(paymentId: number, dto: RejectPaymentDto, user: any) {
    const reason = typeof dto?.rejectionReason === 'string'
      ? dto.rejectionReason.trim()
      : '';
    if (!reason) throw new BadRequestException('A rejection reason is required.');
    if (reason.length > 500) {
      throw new BadRequestException('Rejection reason cannot exceed 500 characters.');
    }
    const uid = await this.uid(user);
    const rejectedAt = new Date();

    const result = await this.inTx(async (m) => {
      const { payment, wf } = await this.lock(paymentId, m);
      const oldPaymentStatus = (payment.payment_status ?? '').toUpperCase();
      const oldBankStatus = wf.bank_status as BankStatus;
      if (!wf.ovp_sent || !canTransition(oldBankStatus, BankStatus.REJECTED_FROM_BANK)) {
        throw new ConflictException(
          `A bank rejection cannot be recorded before bank submission or from status ${oldBankStatus}.`,
        );
      }
      if (oldPaymentStatus === 'PAID' || oldBankStatus === BankStatus.ACCEPTED) {
        throw new ConflictException('An accepted or settled payment cannot be rejected.');
      }

      const rejectionType = PaymentRejectionType.REJECTED_FROM_BANK;
      const newPaymentStatus = 'REJECTED_FROM_BANK';
      wf.bank_status = BankStatus.REJECTED_FROM_BANK;
      wf.bank_rejection_reason = reason;
      wf.bank_rejected_at = rejectedAt;
      wf.bank_rejected_by = uid;
      wf.reversal_required = 0;

      payment.payment_status = newPaymentStatus;
      wf.rejection_type = rejectionType;
      wf.rejection_reason = reason;
      wf.rejected_at = rejectedAt;
      wf.rejected_by = uid;
      await this.workflowRepo.save(wf, m);
      await m.getRepository(ApPayment).save(payment);

      await this.auditRepo.logEvent(
        {
          paymentId,
          sourceWaitingId: payment.source_payment_waiting_id,
          action: 'BANK_REJECTED',
          oldStatus: oldPaymentStatus,
          newStatus: newPaymentStatus,
          oldValue: JSON.stringify({
            paymentStatus: oldPaymentStatus,
            bankStatus: oldBankStatus,
          }),
          newValue: JSON.stringify({
            paymentStatus: newPaymentStatus,
            bankStatus: wf.bank_status,
            rejectionType,
            rejectedBy: uid,
            rejectedAt: rejectedAt.toISOString(),
          }),
          reason,
          performedBy: uid,
          performedAt: rejectedAt,
        },
        m,
      );
      return { payment, wf };
    });

    await this.project(result.wf, result.payment.payment_status);
    return {
      paymentId,
      paymentStatus: result.payment.payment_status,
      rejectionType: result.wf.rejection_type,
      rejectionReason: result.wf.rejection_reason,
      rejectedBy: result.wf.rejected_by,
      rejectedAt: result.wf.rejected_at?.toISOString() ?? null,
      ...this.view(result.wf),
    };
  }

  /**
   * Forward the SWIFT copy to the Java/Tomcat document service, then retain
   * the AP version/audit record and project the Java documents.document_key
   * into Inventory payment_waiting_list.swift_copy_id.
   */
  async uploadSwiftCopy(
    paymentId: number,
    file: {
      buffer: Buffer;
      originalname?: string;
      mimetype?: string;
      size?: number;
    },
    user: any,
    authorization?: string,
  ) {
    if (!file?.buffer?.length) {
      throw new BadRequestException('SWIFT file is required.');
    }

    const uid = await this.uid(user);
    const payment = await this.dataSource.getRepository(ApPayment).findOne({
      where: { id: paymentId, is_deleted: 0 },
    });
    if (!payment) throw new NotFoundException('Supplier payment not found');

    const waitingId = Number(payment.source_payment_waiting_id);
    if (!Number.isSafeInteger(waitingId) || waitingId <= 0) {
      throw new BadRequestException('Payment has no source waiting-list record.');
    }

    const category = 'PAYMENT_DOCUMENT';
    const documentTypeKey = 143; // SWIFT Copy, company_key=4, category_key=19
    const originalName = (file.originalname || 'swift-copy').replace(/[\\/\0]/g, '_');
    const extension = extname(originalName).toLowerCase();
    if (!['.pdf', '.jpg', '.jpeg', '.png'].includes(extension)) {
      throw new BadRequestException('Only PDF, JPG and PNG files are allowed.');
    }

    // Java's existing /document/upload/public endpoint is permitAll, but it
    // enforces a strict 2 MB limit. Keep this server-side only; never expose
    // the Java endpoint directly to the browser.
    if (file.buffer.length > 2 * 1024 * 1024) {
      throw new BadRequestException('SWIFT file exceeds Java public endpoint limit (2 MB).');
    }

    const javaBaseUrl = (process.env.JAVA_DOCUMENT_API_BASE_URL || '').trim().replace(/\/+$/, '');
    const uploadUrl = (process.env.JAVA_DOCUMENT_UPLOAD_URL || `${javaBaseUrl}/document/upload/public`).trim();
    if (!javaBaseUrl || !uploadUrl) {
      throw new BadRequestException('Java document service URL is not configured. Set JAVA_DOCUMENT_API_BASE_URL.');
    }

    const storedName = `AP_SWIFT_${paymentId}_${Date.now()}_${randomUUID().slice(0, 8)}${extension}`;
    const form = new FormData();
    // Java declares @RequestPart DocumentRequest, so send this part as JSON,
    // not as a plain text form field.
    form.append(
      'documentRequest',
      new Blob(
        [JSON.stringify({
          documentCategory: category,
          docTypeKey: documentTypeKey,
          transactionKey: waitingId,
          beneficiaryKey: null,
          rowId: null,
        })],
        { type: 'application/json' },
      ),
    );
    form.append(
      'document',
      new Blob([new Uint8Array(file.buffer)], { type: file.mimetype || 'application/octet-stream' }),
      storedName,
    );

    const uploadResponse = await fetch(uploadUrl, {
      method: 'POST',
      headers: { Accept: 'application/json' },
      body: form,
      signal: AbortSignal.timeout(Number(process.env.JAVA_DOCUMENT_API_TIMEOUT_MS || 30000)),
    });
    const uploadText = await uploadResponse.text();
    if (!uploadResponse.ok) {
      this.logger.error(`Java public SWIFT upload failed (${uploadResponse.status}): ${uploadText.slice(0, 1000)}`);
      throw new BadRequestException(
        `Tomcat public document upload failed (${uploadResponse.status}). ${uploadText.slice(0, 300)}`,
      );
    }

    // The public upload response contains no document_key, and the Java GET
    // lookup endpoint is authenticated. Resolve the exact uploaded row using
    // the existing read-only User Service DB connection instead.
    const documentRows = await this.userDataSource.query(
      `SELECT document_key AS documentKey
         FROM alchem_user_service.documents
        WHERE transaction_key = ?
          AND doc_type_key = ?
          AND doc_category_key = ?
          AND document_name = ?
        ORDER BY document_key DESC
        LIMIT 1`,
      [waitingId, documentTypeKey, 19, storedName],
    );
    const javaDocumentKey = Number(documentRows?.[0]?.documentKey);
    if (!Number.isSafeInteger(javaDocumentKey) || javaDocumentKey <= 0) {
      this.logger.error(
        `Java public upload succeeded but document metadata lookup failed (waitingId=${waitingId}, name=${storedName}).`,
      );
      throw new BadRequestException(
        'SWIFT file was uploaded to Tomcat, but its document_key could not be resolved. Check read access to alchem_user_service.documents.',
      );
    }

    // Store the remote Java document reference in AP's existing version table.
    // No local file path is stored and no database schema change is needed.
    const result = await this.inTx(async (m) => {
      const { payment: lockedPayment } = await this.lock(paymentId, m);
      if (Number(lockedPayment.source_payment_waiting_id) !== waitingId) {
        throw new ConflictException('Payment source changed while the SWIFT document was being uploaded.');
      }
      const document = await this.swiftRepo.createVersion(
        {
          payment_id: paymentId,
          source_payment_waiting_id: waitingId,
          storage_path: `java-document:${javaDocumentKey}`,
          original_name: originalName,
          mime_type: file.mimetype ?? null,
          file_size: file.size != null ? String(file.size) : null,
          uploaded_by: uid,
        },
        m,
      );
      await this.auditRepo.logEvent(
        {
          paymentId,
          sourceWaitingId: waitingId,
          action: 'SWIFT_COPY_UPLOADED',
          newValue: JSON.stringify({
            apDocumentVersionId: document.id,
            javaDocumentKey,
            version: document.version_no,
            storedName,
          }),
          performedBy: uid,
        },
        m,
      );
      return { document, waitingId };
    });

    await this.inventoryDs.query(
      `UPDATE payment_waiting_list
          SET swift_copy_id = ?,
              swift_copy_updated_date = NOW(),
              updated_at = NOW()
        WHERE payment_waiting_id = ?`,
      [String(javaDocumentKey), result.waitingId],
    );

    return {
      success: true,
      paymentId,
      paymentWaitingId: result.waitingId,
      swift_copy_id: String(javaDocumentKey),
      java_document_key: javaDocumentKey,
      swift_copy_updated_date: result.document.uploaded_at ?? new Date(),
      version_no: result.document.version_no,
      original_name: originalName,
      storage: 'TOMCAT',
    };
  }

  // ───────────── Read helper (for list/detail enrichment) ─────────────

  view(wf: ApPaymentWorkflow | undefined | null) {
    return {
      ovp: {
        sentToBank: !!wf?.ovp_sent,
        sentDate: wf?.ovp_sent_date ?? null,
        referenceNumber: wf?.ovp_reference_no ?? null,
        documentAvailable: !!wf?.ovp_document_path,
      },
      bank: {
        status: wf?.bank_status ?? BankStatus.PENDING,
        rejectionReason: wf?.bank_rejection_reason ?? null,
        rejectedAt: wf?.bank_rejected_at ?? null,
        rejectedBy: wf?.bank_rejected_by ?? null,
      },
      rejection: {
        type: wf?.rejection_type ?? null,
        reason: wf?.rejection_reason ?? null,
        rejectedAt: wf?.rejected_at ?? null,
        rejectedBy: wf?.rejected_by ?? null,
      },
    };
  }

  // ───────────── internals ─────────────

  private async inTx<T>(fn: (m: EntityManager) => Promise<T>): Promise<T> {
    const qr = this.dataSource.createQueryRunner();
    await qr.connect();
    await qr.startTransaction();
    try {
      const out = await fn(qr.manager);
      await qr.commitTransaction();
      return out;
    } catch (e) {
      await qr.rollbackTransaction();
      throw e;
    } finally {
      await qr.release();
    }
  }

  private async lock(paymentId: number, m: EntityManager) {
    const payment = await m
      .getRepository(ApPayment)
      .createQueryBuilder('payment')
      .setLock('pessimistic_write')
      .where('payment.id = :paymentId', { paymentId })
      .andWhere('payment.is_deleted = 0')
      .getOne();
    if (!payment) throw new NotFoundException('Supplier payment not found');
    if (!payment.source_payment_waiting_id) {
      throw new BadRequestException('Payment has no source waiting-list record.');
    }
    const wf =
      (await this.workflowRepo.findByPaymentIdForUpdate(paymentId, m)) ??
      (await this.workflowRepo.ensure(paymentId, payment.source_payment_waiting_id, m));
    if (!wf) throw new NotFoundException('Payment workflow record could not be created');
    return { payment, wf };
  }

  /**
   * Projection to the Purchase DB runs after the Accounts commit; the Accounts row
   * remains authoritative if downstream synchronization fails.
   */
  /**
   * Projection to the Purchase DB runs after the Accounts commit; the Accounts row
   * remains authoritative if downstream synchronization fails.
   */
  private async project(
    wf: ApPaymentWorkflow,
    paymentStatus?: string | null,
  ): Promise<void> {
    const sentToBankValue = wf.ovp_sent ? 'YES' : 'NO';
    const effectivePaymentStatus =
      paymentStatus ?? (wf.ovp_sent ? 'OVP_SENT' : 'BANK_SLIP_CREATED');

    // Record the actual event timestamp in Inventory using MySQL NOW().
    // NOW() follows the MySQL session timezone (configured as Asia/Kolkata).
    // COALESCE preserves the first submission timestamp on subsequent
    // workflow projections; a reset to NO clears it for a later resubmission.
    await this.inventoryDs.query(
      `UPDATE payment_waiting_list
          SET sent_to_bank = ?,
              sent_to_bank_date = CASE
                WHEN ? = 'YES' THEN COALESCE(sent_to_bank_date, NOW())
                ELSE NULL
              END,
              payment_status = ?,
              updated_at = NOW()
        WHERE payment_waiting_id = ?`,
      [
        sentToBankValue,
        sentToBankValue,
        effectivePaymentStatus,
        wf.source_payment_waiting_id,
      ],
    );

    // These columns are optional on older Inventory deployments.
    try {
      await this.inventoryDs.query(
        `UPDATE payment_waiting_list
            SET ovp_sent_date = ?,
                bank_status = ?,
                bank_rejection_reason = ?,
                bank_rejected_at = ?,
                bank_rejected_by = ?,
                updated_at = NOW()
          WHERE payment_waiting_id = ?`,
        [
          wf.ovp_sent_date ?? null,
          wf.bank_status,
          wf.bank_rejection_reason ?? null,
          wf.bank_rejected_at ?? null,
          wf.bank_rejected_by ?? null,
          wf.source_payment_waiting_id,
        ],
      );
    } catch (e: any) {
      if (e?.code !== 'ER_BAD_FIELD_ERROR' && e?.errno !== 1054) {
        this.logger.error(
          `Optional workflow projection failed for waiting_id=${wf.source_payment_waiting_id}: ${e?.message}`,
        );
      }
    }
  }

  private async uid(user: any): Promise<number> {
    const explicitUserKey = Number(user?.user_key);
    if (Number.isSafeInteger(explicitUserKey) && explicitUserKey > 0) {
      return explicitUserKey;
    }

    const identity = user?.username ?? user?.email;
    if (typeof identity === 'string' && identity.trim()) {
      const rows = await this.userDataSource.query(
        `SELECT user_key FROM users WHERE username = ? OR email_id = ? LIMIT 1`,
        [identity.trim(), identity.trim()],
      );
      const userKey = Number(rows?.[0]?.user_key);
      if (Number.isSafeInteger(userKey) && userKey > 0) return userKey;
    }

    throw new ForbiddenException('Authenticated user required.');
  }

  /** TODO: align with the real role model (auth/interfaces/current-user.interface.ts not reviewed). */
  private assertCorrector(user: any) {
    const allowed = (process.env.AP_CORRECTION_ROLES ?? 'ADMIN,ACCOUNTS_MANAGER')
      .split(',').map((r) => r.trim().toUpperCase()).filter(Boolean);
    const roles: string[] = [...(Array.isArray(user?.roles) ? user.roles : []), user?.role]
      .filter(Boolean).map((r: any) => String(r).toUpperCase());
    if (!roles.some((r) => allowed.includes(r))) {
      throw new ForbiddenException('You are not authorized to perform this action.');
    }
  }

  private assertNotFuture(d: string) {
    const today = getBusinessToday();
    if (d.slice(0, 10) > today) throw new BadRequestException('OVP sent date cannot be in the future.');
  }

  private fmtDate(d: unknown): string | null {
    if (!d) return null;
    return formatDatabaseDateOnly(d as Date | string) ?? '';
  }
}