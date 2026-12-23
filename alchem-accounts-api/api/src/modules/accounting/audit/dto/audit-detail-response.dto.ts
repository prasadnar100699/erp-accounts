export class AuditDetailResponseDto {
  id: string;

  timestamp: Date;

  userId?: number;
  userName?: string;

  module: string;

  entityType: string;
  entityId: string;

  referenceNumber?: string | null;

  action: string;
  status: string;

  company?: string | number | null;
  fiscalPeriodId?: number | null;

  oldValue?: Record<string, any> | null;
  newValue?: Record<string, any> | null;
  changedFields?: any[];

  remarks?: string | null;

  timeline?: any[];
  relatedRecords?: any[];

  raw?: Record<string, any>;
}
