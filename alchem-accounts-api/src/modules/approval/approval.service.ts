import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

export type ApprovalOperation = 'CREATE' | 'EDIT' | 'DELETE';

@Injectable()
export class ApprovalService {
  constructor(
    @InjectDataSource() private readonly accountsDb: DataSource,
    @InjectDataSource('users') private readonly usersDb: DataSource,
  ) {}

  private usersTable(): string {
    const database = String(this.usersDb.options.database || '').replace(/`/g, '');
    if (!database) throw new Error('USER_DB_NAME is not configured.');
    return `\`${database}\`.users`;
  }

  private normalizeModuleCode(moduleCode: string): string {
    const value = String(moduleCode || '').trim().toUpperCase();
    if (!/^[A-Z][A-Z0-9_]{1,59}$/.test(value)) throw new BadRequestException('Invalid module code.');
    return value;
  }

  async getCompanyKey(userKey: number): Promise<number> {
    if (!Number.isInteger(Number(userKey)) || Number(userKey) <= 0) throw new BadRequestException('Authenticated user key is missing.');
    const rows = await this.usersDb.query('SELECT company_key FROM users WHERE user_key = ? AND active = b\'1\' LIMIT 1', [userKey]);
    if (!rows?.[0]) throw new NotFoundException('Active company user was not found.');
    return Number(rows[0].company_key);
  }

  /** Safe user directory: deliberately excludes password and personal/HR fields. */
  async listCompanyUsers(userKey: number) {
    const companyKey = await this.getCompanyKey(userKey);
    return this.usersDb.query(
      `SELECT user_key, emp_id, first_name, middle_name, last_name, username, email_id
       FROM users WHERE company_key = ? AND active = b'1'
       ORDER BY first_name, last_name, user_key`,
      [companyKey],
    ).then((rows: any[]) => rows.map((u) => ({
      user_key: Number(u.user_key), emp_id: u.emp_id,
      first_name: u.first_name, middle_name: u.middle_name,
      last_name: u.last_name, full_name: [u.first_name, u.middle_name, u.last_name].filter(Boolean).join(' '),
      username: u.username, email_id: u.email_id,
    })));
  }

  async getModuleSettings(userKey: number, moduleCode: string) {
    const companyKey = await this.getCompanyKey(userKey);
    const module = this.normalizeModuleCode(moduleCode);
    const [settings, approvers] = await Promise.all([
      this.accountsDb.query(
        `SELECT operation_code, approval_enabled FROM approval_module_settings
         WHERE company_key = ? AND module_code = ?`, [companyKey, module]),
      this.accountsDb.query(
        `SELECT a.user_key, u.emp_id, u.first_name, u.middle_name, u.last_name, u.username, u.email_id
         FROM approval_module_approvers a
         INNER JOIN ${this.usersTable()} u ON u.user_key = a.user_key
         WHERE a.company_key = ? AND a.module_code = ? AND u.company_key = ? AND u.active = b'1'
         ORDER BY u.first_name, u.last_name`, [companyKey, module, companyKey]),
    ]);
    const operations: Record<string, boolean> = { CREATE: false, EDIT: false, DELETE: false };
    for (const row of settings) operations[row.operation_code] = !!row.approval_enabled;
    return { company_key: companyKey, module_code: module, operations, approvers: approvers.map((u: any) => ({
      user_key: Number(u.user_key), emp_id: u.emp_id,
      full_name: [u.first_name, u.middle_name, u.last_name].filter(Boolean).join(' '),
      username: u.username, email_id: u.email_id,
    })) };
  }

  async saveModuleSettings(userKey: number, moduleCode: string, input: { operations?: Partial<Record<ApprovalOperation, boolean>>; approver_ids?: number[] }) {
    const companyKey = await this.getCompanyKey(userKey);
    const module = this.normalizeModuleCode(moduleCode);
    const validOperations: ApprovalOperation[] = ['CREATE', 'EDIT', 'DELETE'];
    const approverIds = [...new Set((input.approver_ids || []).map(Number))];
    if (approverIds.some((id) => !Number.isInteger(id) || id <= 0)) throw new BadRequestException('Invalid approver user key.');
    if (approverIds.length) {
      const placeholders = approverIds.map(() => '?').join(',');
      const valid = await this.usersDb.query(
        `SELECT user_key FROM users WHERE company_key = ? AND active = b'1' AND user_key IN (${placeholders})`,
        [companyKey, ...approverIds],
      );
      if (valid.length !== approverIds.length) throw new BadRequestException('One or more selected approvers are inactive or do not belong to this company.');
    }
    await this.accountsDb.transaction(async (manager) => {
      for (const operation of validOperations) {
        if (input.operations?.[operation] === undefined) continue;
        await manager.query(
          `INSERT INTO approval_module_settings (company_key, module_code, operation_code, approval_enabled, created_by, updated_by)
           VALUES (?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE approval_enabled = VALUES(approval_enabled), updated_by = VALUES(updated_by)`,
          [companyKey, module, operation, input.operations[operation] ? 1 : 0, userKey, userKey],
        );
      }
      if (input.approver_ids !== undefined) {
        // Synchronize module-level approvers and also reconcile every still-open
        // request. A request must not retain a removed approver or miss a newly
        // assigned approver merely because it was submitted before settings changed.
        const currentRows = await manager.query(
          `SELECT user_key FROM approval_module_approvers
           WHERE company_key = ? AND module_code = ?`,
          [companyKey, module],
        );
        const currentIds = new Set<number>(
          (currentRows as Array<{ user_key: number | string }>).map((row) => Number(row.user_key)),
        );
        const desiredIds = new Set<number>(approverIds);
        const removedIds = Array.from(currentIds).filter((id) => !desiredIds.has(id));

        if (removedIds.length) {
          const placeholders = removedIds.map(() => '?').join(',');
          await manager.query(
            `DELETE FROM approval_module_approvers
             WHERE company_key = ? AND module_code = ? AND user_key IN (${placeholders})`,
            [companyKey, module, ...removedIds],
          );
        }
        for (const approverId of approverIds) {
          if (currentIds.has(approverId)) continue;
          await manager.query(
            `INSERT IGNORE INTO approval_module_approvers
             (company_key, module_code, user_key, assigned_by) VALUES (?, ?, ?, ?)`,
            [companyKey, module, approverId, userKey],
          );
        }

        // Keep the assignment snapshot on pending requests aligned with the
        // current module configuration. Historical approved/rejected requests
        // are deliberately left untouched.
        await manager.query(
          `DELETE ra FROM approval_request_approvers ra
           INNER JOIN approval_requests r ON r.id = ra.request_id
           WHERE r.company_key = ? AND r.module_code = ? AND r.status = 'PENDING'
             AND NOT EXISTS (
               SELECT 1 FROM approval_module_approvers ma
               WHERE ma.company_key = r.company_key AND ma.module_code = r.module_code
                 AND ma.user_key = ra.user_key
             )`,
          [companyKey, module],
        );
        if (approverIds.length) {
          await manager.query(
            `INSERT IGNORE INTO approval_request_approvers (request_id, user_key)
             SELECT r.id, ma.user_key
             FROM approval_requests r
             INNER JOIN approval_module_approvers ma
               ON ma.company_key = r.company_key AND ma.module_code = r.module_code
             WHERE r.company_key = ? AND r.module_code = ? AND r.status = 'PENDING'`,
            [companyKey, module],
          );
        }
      }
    });
    return this.getModuleSettings(userKey, module);
  }

  /** Returns null when auto-approved; otherwise returns a pending request. */
  async submitRequest(args: { userKey: number; moduleCode: string; operation: ApprovalOperation; entityType: string; entityId?: string | number | null; payload: Record<string, any> }) {
    const companyKey = await this.getCompanyKey(args.userKey);
    const module = this.normalizeModuleCode(args.moduleCode);
    const settingRows = await this.accountsDb.query(
      `SELECT approval_enabled FROM approval_module_settings WHERE company_key = ? AND module_code = ? AND operation_code = ? LIMIT 1`,
      [companyKey, module, args.operation],
    );
    const enabled = !!settingRows?.[0]?.approval_enabled;
    const approverRows = await this.accountsDb.query(
      `SELECT a.user_key FROM approval_module_approvers a
       INNER JOIN ${this.usersTable()} u ON u.user_key = a.user_key
       WHERE a.company_key = ? AND a.module_code = ? AND u.company_key = ? AND u.active = b'1'`,
      [companyKey, module, companyKey],
    );
    const approverIds = approverRows.map((r: any) => Number(r.user_key));
    // Approval disabled OR no active approver assigned => auto-approve. Never fall back to Admin.
    if (!enabled || approverIds.length === 0) return null;

    return this.accountsDb.transaction(async (manager) => {
      const result = await manager.query(
        `INSERT INTO approval_requests (company_key, module_code, operation_code, entity_type, entity_id, payload, requested_by, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING')`,
        [companyKey, module, args.operation, args.entityType, args.entityId == null ? null : String(args.entityId), JSON.stringify(args.payload), args.userKey],
      );
      const requestId = Number(result.insertId);
      for (const approverId of approverIds) {
        await manager.query('INSERT INTO approval_request_approvers (request_id, user_key) VALUES (?, ?)', [requestId, approverId]);
      }
      await manager.query(
        `INSERT INTO approval_request_history (request_id, action_code, actor_user_key, remarks) VALUES (?, 'SUBMITTED', ?, NULL)`,
        [requestId, args.userKey],
      );
      const operationLabel = args.operation.toLowerCase();
      // Notify only the requester and users assigned to this exact request.
      await manager.query(
        `INSERT INTO approval_notifications
          (company_key, recipient_user_key, request_id, notification_type, title, message)
         VALUES (?, ?, ?, 'REQUEST_SUBMITTED', ?, ?)
         ON DUPLICATE KEY UPDATE id = id`,
        [companyKey, args.userKey, requestId, `${module} request submitted`, `Your ${module} ${operationLabel} request #${requestId} was submitted.`],
      );
      for (const approverId of approverIds) {
        if (approverId === args.userKey) continue;
        await manager.query(
          `INSERT INTO approval_notifications
            (company_key, recipient_user_key, request_id, notification_type, title, message)
           VALUES (?, ?, ?, 'APPROVAL_REQUIRED', ?, ?)`,
          [companyKey, approverId, requestId, `${module} approval required`, `${module} ${operationLabel} request #${requestId} is waiting for your review.`],
        );
      }
      return { success: true, pending_approval: true, request_id: requestId, message: `${module} ${operationLabel} submitted for approval.` };
    });
  }

  async listRequests(userKey: number, moduleCode?: string) {
    const companyKey = await this.getCompanyKey(userKey);
    const params: any[] = [companyKey, userKey, userKey];
    let moduleFilter = '';
    if (moduleCode) { moduleFilter = ' AND r.module_code = ?'; params.push(this.normalizeModuleCode(moduleCode)); }
    return this.accountsDb.query(
      `SELECT DISTINCT r.* FROM approval_requests r
       LEFT JOIN approval_request_approvers ra ON ra.request_id = r.id
       WHERE r.company_key = ? AND (r.requested_by = ? OR ra.user_key = ?) ${moduleFilter}
       ORDER BY r.created_at DESC LIMIT 250`, params,
    );
  }

  /** Pending requests assigned to the authenticated user only. */
  async listAssignedPendingRequests(userKey: number, moduleCode?: string) {
    const companyKey = await this.getCompanyKey(userKey);
    let moduleFilter = '';
    if (moduleCode) moduleFilter = ' AND r.module_code = ?';
    const rows = await this.accountsDb.query(
      `SELECT r.*, 'APPROVER' AS viewer_role
         FROM approval_requests r
         INNER JOIN approval_request_approvers ra ON ra.request_id = r.id AND ra.user_key = ?
        WHERE r.company_key = ? AND r.status = 'PENDING' ${moduleFilter}
        ORDER BY r.created_at DESC LIMIT 250`,
      // query uses company first in the where clause only; join placeholder comes first
      [userKey, companyKey, ...(moduleCode ? [this.normalizeModuleCode(moduleCode)] : [])],
    );
    return rows;
  }

  async listMyRequests(userKey: number, moduleCode?: string) {
    const companyKey = await this.getCompanyKey(userKey);
    const params: any[] = [companyKey, userKey];
    let moduleFilter = '';
    if (moduleCode) { moduleFilter = ' AND r.module_code = ?'; params.push(this.normalizeModuleCode(moduleCode)); }
    return this.accountsDb.query(
      `SELECT r.*, 'REQUESTER' AS viewer_role FROM approval_requests r
        WHERE r.company_key = ? AND r.requested_by = ? ${moduleFilter}
        ORDER BY r.created_at DESC LIMIT 250`, params,
    );
  }

  async listNotifications(userKey: number, limit = 30) {
    const companyKey = await this.getCompanyKey(userKey);
    const safeLimit = Math.min(Math.max(Number(limit) || 30, 1), 100);
    const rows = await this.accountsDb.query(
      `SELECT id, request_id, notification_type, title, message, read_at, created_at
         FROM approval_notifications
        WHERE company_key = ? AND recipient_user_key = ?
        ORDER BY created_at DESC LIMIT ${safeLimit}`,
      [companyKey, userKey],
    );
    const unread = await this.accountsDb.query(
      `SELECT COUNT(*) AS total FROM approval_notifications
        WHERE company_key = ? AND recipient_user_key = ? AND read_at IS NULL`,
      [companyKey, userKey],
    );
    return { items: rows, unread_count: Number(unread?.[0]?.total || 0) };
  }

  async markAllNotificationsRead(userKey: number) {
    const companyKey = await this.getCompanyKey(userKey);
    await this.accountsDb.query(
      `UPDATE approval_notifications SET read_at = NOW()
        WHERE company_key = ? AND recipient_user_key = ? AND read_at IS NULL`,
      [companyKey, userKey],
    );
    return { success: true };
  }

  async markNotificationRead(userKey: number, notificationId: number) {
    const companyKey = await this.getCompanyKey(userKey);
    const result = await this.accountsDb.query(
      `UPDATE approval_notifications SET read_at = NOW()
        WHERE id = ? AND company_key = ? AND recipient_user_key = ? AND read_at IS NULL`,
      [notificationId, companyKey, userKey],
    );
    return { success: true, updated: Number(result?.affectedRows || 0) > 0 };
  }

  /**
   * Returns the current review policy. The current module configuration is the
   * source of truth; request_approvers is only a snapshot for notifications/history.
   * If approval is disabled or no approvers remain, any active company user may
   * complete an already-pending request so old requests do not become stranded.
   */
  private async getReviewPolicy(companyKey: number, moduleCode: string, operationCode: string) {
    const rows = await this.accountsDb.query(
      `SELECT
         COALESCE(MAX(s.approval_enabled), 0) AS approval_enabled,
         COUNT(DISTINCT u.user_key) AS approver_count
       FROM (SELECT ? AS company_key, ? AS module_code, ? AS operation_code) scope
       LEFT JOIN approval_module_settings s
         ON s.company_key = scope.company_key AND s.module_code = scope.module_code
        AND s.operation_code = scope.operation_code
       LEFT JOIN approval_module_approvers ma
         ON ma.company_key = scope.company_key AND ma.module_code = scope.module_code
       LEFT JOIN ${this.usersTable()} u
         ON u.user_key = ma.user_key AND u.company_key = scope.company_key AND u.active = b'1'`,
      [companyKey, moduleCode, operationCode],
    );
    return {
      approvalEnabled: !!Number(rows?.[0]?.approval_enabled),
      approverCount: Number(rows?.[0]?.approver_count || 0),
    };
  }

  async assertCanReview(requestId: number, userKey: number) {
    const companyKey = await this.getCompanyKey(userKey);
    const rows = await this.accountsDb.query(
      `SELECT r.* FROM approval_requests r
       WHERE r.id = ? AND r.company_key = ? AND r.status = 'PENDING' LIMIT 1`,
      [requestId, companyKey],
    );
    if (!rows?.[0]) throw new BadRequestException('This receipt has no pending approval request, or it has already been processed. Refresh the receipt list.');

    const request = rows[0];
    const policy = await this.getReviewPolicy(companyKey, String(request.module_code), String(request.operation_code));
    if (policy.approvalEnabled && policy.approverCount > 0) {
      const assigned = await this.accountsDb.query(
        `SELECT 1 FROM approval_module_approvers
         WHERE company_key = ? AND module_code = ? AND user_key = ? LIMIT 1`,
        [companyKey, request.module_code, userKey],
      );
      if (!assigned?.length) {
        throw new BadRequestException('You are not currently assigned to approve this receipt. Contact the approval administrator or ask them to update the approver list.');
      }
    }
    return request;
  }

  async claimPendingEntityForReview(moduleCode: string, entityType: string, entityId: string | number, userKey: number) {
    const companyKey = await this.getCompanyKey(userKey);
    const module = this.normalizeModuleCode(moduleCode);
    const rows = await this.accountsDb.query(
      `SELECT r.* FROM approval_requests r
       WHERE r.company_key = ? AND r.module_code = ? AND r.entity_type = ?
         AND r.entity_id = ? AND r.status = 'PENDING'
       ORDER BY r.created_at DESC LIMIT 1`,
      [companyKey, module, entityType, String(entityId)],
    );
    if (!rows?.[0]) {
      // When approval is disabled (or no active approvers are configured), new
      // receipts are intentionally created without an approval_requests row.
      // Allow the receipt workflow to proceed directly instead of treating the
      // missing row as an error. Keep the error when approval is still required.
      const policy = await this.getReviewPolicy(companyKey, module, 'CREATE');
      if (!policy.approvalEnabled || policy.approverCount === 0) return null;
      throw new BadRequestException('No pending approval request exists for this receipt. Approval is currently required; ask the approval administrator to check the request and approver configuration.');
    }
    return this.claimForReview(Number(rows[0].id), userKey);
  }

  /** Atomically claims a pending request so two assigned approvers cannot execute it twice. */
  async claimForReview(requestId: number, userKey: number) {
    const request = await this.assertCanReview(requestId, userKey);
    const result = await this.accountsDb.query(
      `UPDATE approval_requests SET status = 'PROCESSING'
       WHERE id = ? AND company_key = ? AND status = 'PENDING'`,
      [requestId, request.company_key],
    );
    if (!result?.affectedRows) throw new BadRequestException('This approval request is already being reviewed or has been completed.');
    return request;
  }

  async releaseReviewClaim(requestId: number) {
    await this.accountsDb.query(
      `UPDATE approval_requests SET status = 'PENDING' WHERE id = ? AND status = 'PROCESSING'`,
      [requestId],
    );
  }

  async finishReview(requestId: number, userKey: number, decision: 'APPROVED' | 'REJECTED', remarks?: string) {
    const companyKey = await this.getCompanyKey(userKey);
    const result = await this.accountsDb.query(
      `UPDATE approval_requests r SET r.status = ?, r.reviewed_by = ?, r.reviewed_at = NOW(), r.remarks = ?
       WHERE r.id = ? AND r.company_key = ? AND r.status IN ('PENDING','PROCESSING')
         AND (
           NOT EXISTS (
             SELECT 1 FROM approval_module_settings s
             WHERE s.company_key = r.company_key AND s.module_code = r.module_code
               AND s.operation_code = r.operation_code AND s.approval_enabled = 1
           )
           OR NOT EXISTS (
             SELECT 1 FROM approval_module_approvers ma
             WHERE ma.company_key = r.company_key AND ma.module_code = r.module_code
           )
           OR EXISTS (
             SELECT 1 FROM approval_module_approvers ma
             WHERE ma.company_key = r.company_key AND ma.module_code = r.module_code
               AND ma.user_key = ?
           )
         )`,
      [decision, userKey, remarks || null, requestId, companyKey, userKey],
    );
    if (!result?.affectedRows) throw new BadRequestException('This approval request has already been reviewed.');
    await this.accountsDb.query(
      `INSERT INTO approval_request_history (request_id, action_code, actor_user_key, remarks) VALUES (?, ?, ?, ?)`,
      [requestId, decision, userKey, remarks || null],
    );
    const requestRows = await this.accountsDb.query(
      `SELECT company_key, module_code, operation_code, requested_by FROM approval_requests WHERE id = ? AND company_key = ? LIMIT 1`,
      [requestId, companyKey],
    );
    const request = requestRows?.[0];
    if (request) {
      const recipients = await this.accountsDb.query(
        `SELECT user_key FROM approval_request_approvers WHERE request_id = ? UNION SELECT ? AS user_key`,
        [requestId, Number(request.requested_by)],
      );
      const title = `${request.module_code} request ${decision.toLowerCase()}`;
      const body = `${request.module_code} ${String(request.operation_code).toLowerCase()} request #${requestId} was ${decision.toLowerCase()}.${remarks ? ` Remark: ${remarks}` : ''}`;
      for (const recipient of recipients) {
        await this.accountsDb.query(
          `INSERT INTO approval_notifications
            (company_key, recipient_user_key, request_id, notification_type, title, message)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [companyKey, Number(recipient.user_key), requestId, decision, title, body],
        );
      }
    }
    return { success: true, status: decision };
  }
}
