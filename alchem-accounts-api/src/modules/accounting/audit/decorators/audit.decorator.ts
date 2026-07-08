import { SetMetadata } from '@nestjs/common';

import { AuditAction } from '../enums/audit-action.enum';
import { AuditEntity } from '../enums/audit-entity.enum';
import { AuditModule } from '../enums/audit-module.enum';

export const AUDIT_METADATA_KEY = 'audit_metadata';

export interface AuditMetadata {
  module: AuditModule;
  entity: AuditEntity;
  action: AuditAction;
  description?: string;
}

export const Audit = (metadata: AuditMetadata) =>
  SetMetadata(AUDIT_METADATA_KEY, metadata);
