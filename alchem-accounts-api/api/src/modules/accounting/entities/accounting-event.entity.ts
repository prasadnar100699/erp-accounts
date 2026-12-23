// src/modules/accounting/entities/accounting-event.entity.ts
import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
  Index,
} from 'typeorm';
import { AccountingEventMappingLine } from './accounting-event-mapping-line.entity';

@Entity({ name: 'accounting_event' })
export class AccountingEvent {
  @PrimaryGeneratedColumn({ type: 'int', name: 'id' })
  id: number;

  @Column({ type: 'varchar', length: 50, unique: true, name: 'event_code', nullable: false })
  eventCode: string;

  @Column({ type: 'varchar', length: 100, name: 'event_name', nullable: false })
  eventName: string;

  @Column({ type: 'text', name: 'description', nullable: true, default: null })
  description: string | null;

  @Index('IDX_accounting_event_is_active')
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

  @OneToMany(
    () => AccountingEventMappingLine,
    (mappingLine) => mappingLine.accountingEvent,
    { eager: false, cascade: false }
  )
  mappingLines: AccountingEventMappingLine[];
}