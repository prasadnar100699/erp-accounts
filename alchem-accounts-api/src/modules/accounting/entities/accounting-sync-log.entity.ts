
import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';

@Entity('accounting_sync_log')
export class AccountingSyncLog {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: string; // Bigint values are handled as strings in JS/TS to avoid precision loss

  @Column({ name: 'source_module', type: 'varchar', length: 50, nullable: true })
  sourceModule: string | null;

  @Column({ name: 'source_id', type: 'bigint', nullable: true })
  sourceId: string | null;

  @Column({ name: 'event_code', type: 'varchar', length: 100, nullable: true })
  eventCode: string | null;

  @Column({ name: 'reference_no', type: 'varchar', length: 255, nullable: true })
  referenceNo: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  status: string | null;

  @Column({ name: 'journal_entry_id', type: 'bigint', nullable: true })
  journalEntryId: string | null;

  @Column({ name: 'payload_json', type: 'json', nullable: true })
  payloadJson: Record<string, any> | null;

  @Column({ name: 'response_json', type: 'json', nullable: true })
  responseJson: Record<string, any> | null;

  @Column({ name: 'error_message', type: 'text', nullable: true })
  errorMessage: string | null;

  @CreateDateColumn({
    name: 'created_at',
    type: 'timestamp',
    default: () => 'CURRENT_TIMESTAMP',
  })
  createdAt: Date;
}