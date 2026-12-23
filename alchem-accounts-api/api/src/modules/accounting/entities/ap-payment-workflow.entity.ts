import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('ap_payment_workflow')
@Index('uq_apw_payment', ['payment_id'], { unique: true })
@Index('idx_apw_waiting', ['source_payment_waiting_id'])
export class ApPaymentWorkflow {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'int' })
  payment_id!: number;

  @Column({ type: 'int' })
  source_payment_waiting_id!: number;

  @Index('idx_apw_bank_status')
  @Column({ type: 'varchar', length: 30, default: 'PENDING' })
  bank_status!: string;

  @Column({ type: 'tinyint', default: 0 })
  ovp_sent!: number;

  @Column({ type: 'date', nullable: true })
  ovp_sent_date?: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  ovp_reference_no?: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  ovp_document_path?: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  ovp_document_name?: string | null;

  @Column({ type: 'int', nullable: true })
  ovp_updated_by?: number | null;

  @Column({ type: 'datetime', precision: 6, nullable: true })
  ovp_updated_at?: Date | null;

  @Column({ type: 'text', nullable: true })
  bank_rejection_reason?: string | null;

  @Column({ type: 'datetime', precision: 6, nullable: true })
  bank_rejected_at?: Date | null;

  @Column({ type: 'int', nullable: true })
  bank_rejected_by?: number | null;

  @Column({ type: 'varchar', length: 30, nullable: true })
  rejection_type?: string | null;

  @Column({ type: 'text', nullable: true })
  rejection_reason?: string | null;

  @Column({ type: 'int', nullable: true })
  rejected_by?: number | null;

  @Column({ type: 'datetime', precision: 6, nullable: true })
  rejected_at?: Date | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  bank_remarks?: string | null;

  @Column({ type: 'tinyint', default: 0 })
  reversal_required!: number;

  @Column({ type: 'int', default: 1 })
  version_no!: number;

  @CreateDateColumn({ type: 'datetime', precision: 6 })
  created_at!: Date;

  @UpdateDateColumn({ type: 'datetime', precision: 6 })
  updated_at!: Date;

  @Column({ type: 'varchar', length: 150, nullable: true })
  ovp_sent_to?: string | null;

  @Column({ type: 'datetime', precision: 6, nullable: true })
  ovp_sent_at?: Date | null;

  @Column({ type: 'varchar', length: 150, nullable: true })
  ovp_updated_by_name?: string | null;

  @Column({ type: 'varchar', length: 30, nullable: true })
  bank_rejection_category?: string | null;

  @Column({ type: 'varchar', length: 150, nullable: true })
  bank_rejected_by_name?: string | null;
}
