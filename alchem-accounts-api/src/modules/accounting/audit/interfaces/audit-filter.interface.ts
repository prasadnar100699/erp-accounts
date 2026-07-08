import { AuditAction } from '../enums/audit-action.enum';
import { AuditStatus } from '../enums/audit-status.enum';

export interface AuditFilterInterface {
  page: number;
  limit: number;

  search?: string;

  module?: string;
  entityType?: string;

  action?: AuditAction;
  status?: AuditStatus;

  userId?: number;
  fiscalPeriodId?: number;

  fromDate?: Date;
  toDate?: Date;

  sortBy?: string;
  sortOrder?: 'ASC' | 'DESC';
}
