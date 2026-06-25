// src/modules/accounting/entities/accounting-event-mapping-line.entity.ts
import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { AccountingEvent } from './accounting-event.entity';
// Corrected relative path and class name
import { ChartOfAccount } from './coa.entity';

@Entity({ name: 'accounting_event_mapping_line' })
export class AccountingEventMappingLine {
  @PrimaryGeneratedColumn({ type: 'int', name: 'id' })
  id: number;

  @Index('IDX_accounting_event_mapping_line_event_id')
  @Column({ type: 'int', name: 'event_id', nullable: false })
  eventId: number;

  @Index('IDX_accounting_event_mapping_line_account_id')
  @Column({ type: 'int', name: 'account_id', nullable: true, default: null })
  accountId: number | null;

  @Index('IDX_accounting_event_mapping_line_entry_type')
  @Column({ type: 'enum', enum: ['DEBIT', 'CREDIT'], name: 'entry_type', nullable: false })
  entryType: 'DEBIT' | 'CREDIT';

  @Column({ type: 'int', name: 'sequence', nullable: false })
  sequence: number;

  @Column({ type: 'varchar', length: 50, name: 'source_field', nullable: true, default: null })
  sourceField: string | null;

  @Index('IDX_accounting_event_mapping_line_is_dynamic')
  @Column({ type: 'integer', name: 'is_dynamic', nullable: false, default: 0 })
  isDynamic: number;

  @Column({ type: 'varchar', length: 50, name: 'dynamic_source', nullable: true, default: null })
  dynamicSource: string | null;

  @Column({ type: 'varchar', length: 255, name: 'description', nullable: true, default: null })
  description: string | null;

  @Column({ type: 'decimal', precision: 19, scale: 4, name: 'fixed_amount', nullable: true, default: null })
  fixedAmount: string | null;

  @Column({ type: 'varchar', length: 20, name: 'amount_modifier', nullable: true, default: null })
  amountModifier: string | null;

  @Column({ type: 'integer', name: 'is_active', nullable: false, default: 1 })
  isActive: number;

  @CreateDateColumn({ type: 'datetime', name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'datetime', name: 'updated_at' })
  updatedAt: Date;

  @Column({ type: 'int', name: 'created_by', nullable: true, default: null })
  createdBy: number | null;

  @Column({ type: 'int', name: 'updated_by', nullable: true, default: null })
  updatedBy: number | null;

  @ManyToOne(() => AccountingEvent, (event) => event.mappingLines, { eager: false, cascade: false })
  @JoinColumn({ name: 'event_id' })
  accountingEvent: AccountingEvent;

  // Swapped CoaEntity -> ChartOfAccount
  @ManyToOne(() => ChartOfAccount, { eager: false, cascade: false })
  @JoinColumn({ name: 'account_id' })
  chartOfAccount: ChartOfAccount | null;
}