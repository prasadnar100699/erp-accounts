export class AuditResponseDto {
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

  remarks?: string | null;
}
