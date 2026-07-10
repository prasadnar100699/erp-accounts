import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

@Entity('ap_notes')
@Index('idx_ap_notes_supplier', ['supplier_id'])
@Index('idx_ap_notes_reference', ['reference_type', 'reference_invoice_id'])
@Index('idx_ap_notes_status', ['status'])
@Index('idx_ap_notes_dates', ['document_date', 'posting_date'])
@Index('idx_ap_notes_type_mode', ['note_type', 'transaction_mode'])
@Index('idx_ap_notes_company', ['company_key'])
@Index('idx_ap_notes_ref_invoice', ['reference_invoice_id'])
@Index('idx_ap_notes_fiscal_period', ['fiscal_period_id'])
@Index('bank_key', ['bank_key'])

// Partial index for remarks (100 chars)
@Index('idx_ap_notes_remarks', ['remarks'])
export class ApNotes {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Column({ type: 'int', nullable: false })
  company_key: number;

  @Column({
    type: 'enum',
    enum: ['CREDIT', 'DEBIT'],
  })
  note_type: 'CREDIT' | 'DEBIT';

  @Column({
    type: 'enum',
    enum: ['FINANCIAL', 'INVENTORY'],
  })
  transaction_mode: 'FINANCIAL' | 'INVENTORY';

  @Column({ type: 'bigint', nullable: false })
  supplier_id: number;

  @Column({
    type: 'enum',
    enum: ['INVOICE', 'ON_ACCOUNT'],
  })
  reference_type: 'INVOICE' | 'ON_ACCOUNT';

  @Column({ type: 'bigint', nullable: true })
  reference_invoice_id: number | null;

  @Column({ type: 'decimal', precision: 18, scale: 2, nullable: false })
  amount: string;

  @Column({
    type: 'decimal',
    precision: 18,
    scale: 2,
    default: '0.00',
    nullable: true,
  })
  tax_amount: string;

  @Column({ type: 'decimal', precision: 18, scale: 2, nullable: false })
  total_amount: string;

  @Column({
    type: 'varchar',
    length: 10,
    default: 'INR',
  })
  currency: string;

  @Column({ type: 'decimal', precision: 18, scale: 6, nullable: true })
  fx_rate: string | null;

  @Column({ type: 'decimal', precision: 18, scale: 2, nullable: false })
  base_amount: string;

  @Column({ type: 'int', nullable: true })
  tax_code_id: number | null;

  @Column({ type: 'date', nullable: false })
  document_date: Date;

  @Column({ type: 'date', nullable: false })
  posting_date: Date;

  @Column({ type: 'int', nullable: true })
  fiscal_period_id: number | null;

  @Column({
    type: 'enum',
    enum: ['DRAFT', 'POSTED', 'CANCELLED'],
    default: 'DRAFT',
  })
  status: 'DRAFT' | 'POSTED' | 'CANCELLED';

  @Column({ type: 'varchar', length: 500, nullable: true })
  remarks: string | null;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @CreateDateColumn({ type: 'datetime', default: () => 'CURRENT_TIMESTAMP' })
  created_at: Date;

  @Column({ type: 'int', nullable: true })
  created_by: number | null;

  @UpdateDateColumn({
    type: 'datetime',
    default: () => 'CURRENT_TIMESTAMP',
    onUpdate: 'CURRENT_TIMESTAMP',
  })
  updated_at: Date;

  @Column({ type: 'int', nullable: true })
  updated_by: number | null;

  @Column({ type: 'int', nullable: true })
  bank_key: number | null;
}