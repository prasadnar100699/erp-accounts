export class CreateAuditLogDto {
  entityType: string;
  entityId: number;
  action: string;

  oldValue?: Record<string, any> | null;
  newValue?: Record<string, any> | null;

  userId: number;
  fiscalPeriodId?: number;
}
