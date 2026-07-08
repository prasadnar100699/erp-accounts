export interface AuditSummaryInterface {
  totalLogs: number;
  todayLogs: number;
  financialLogs: number;
  configurationChanges: number;
  failedOperations: number;
  loginEvents: number;
  logIntegrity: 'VERIFIED' | 'UNVERIFIED';
  retentionYears: number;
  lastSynchronized: Date;
}
