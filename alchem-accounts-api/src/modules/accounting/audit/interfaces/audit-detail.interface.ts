import { AuditEvent } from './audit-event.interface';

export interface AuditDetail extends AuditEvent {
  title: string;
  subtitle?: string;
  description?: string;

  timeline?: {
    title: string;
    timestamp: Date;
    userId?: number;
  }[];

  relatedRecords?: {
    table: string;
    id: number;
    label: string;
  }[];

  raw?: Record<string, any>;
}
