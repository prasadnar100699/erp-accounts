import { Entity, PrimaryGeneratedColumn, Column, UpdateDateColumn } from 'typeorm';

@Entity('ap_payments')
export class ApPayment {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'int', nullable: true })
  fiscal_period_id!: number | null;

  @Column({ type: 'int', nullable: true })
  supplier_key!: number | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  invoice_number!: string | null;

  @Column({ type: 'timestamp', nullable: true })
  created_at!: Date | null;

  @Column({ type: 'int', nullable: true })
  ledger_account_id!: number | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  payment_mode!: string | null;

  @Column({ type: 'decimal', precision: 18, scale: 2, nullable: true })
  amount_need_to_pay!: number | null;

  @Column({ type: 'int', nullable: true })
  source_payment_waiting_id?: number | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  receipt_no?: string | null;

  @Column({ type: 'date', nullable: true })
  invoice_date?: Date | null;

  @Column({ type: 'int', nullable: true })
  company_key?: number | null;

  @Column({ type: 'decimal', precision: 19, scale: 4, nullable: true })
  total_amount?: number | null;

  @Column({ type: 'decimal', precision: 19, scale: 4, nullable: true })
  partial_paid_amount?: number | null;

  @Column({ type: 'decimal', precision: 19, scale: 4, nullable: true })
  credit_amount?: number | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  remark?: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  cheque_number?: string | null;

  @Column({ type: 'date', nullable: true })
  cheque_date?: Date | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  dd_number?: string | null;

  @Column({ type: 'date', nullable: true })
  dd_issue_date?: Date | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  upi_id?: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  upi_transaction_id?: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  bank_reference?: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  payment_status!: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  slip_path!: string | null;

  @Column({ type: 'int', nullable: true })
  confirmed_by?: number | null;

  @Column({ type: 'timestamp', nullable: true })
  confirmed_at?: Date | null;

  @UpdateDateColumn({ type: 'timestamp', nullable: true })
  updated_at?: Date | null;

  @Column({ type: 'int', nullable: true })
  bank_id?: number | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  bank_name?: string | null;

  @Column({ type: 'int', nullable: true })
  created_by?: number | null;

  @Column({ type: 'varchar', length: 150, nullable: true })
  created_by_name?: string | null;

  // ── FX snapshot locked at voucher creation (domestic + international) ──
  @Column({ type: 'varchar', length: 10, nullable: true })
  currency: string | null;

  @Column({ type: 'decimal', precision: 18, scale: 6, nullable: true })
  payment_fx_rate: number | null;

  @Column({ type: 'varchar', length: 10, nullable: true })
  local_currency: string | null;

  @Column({ type: 'decimal', precision: 19, scale: 4, nullable: true })
  local_amount: number | null;

    @Column({ type: 'tinyint', default: 0 })
  is_deleted!: number;

  @Column({ type: 'datetime', precision: 6, nullable: true })
  deleted_at?: Date | null;

  @Column({ type: 'int', nullable: true })
  deleted_by?: number | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  deletion_reason?: string | null;
  // active_waiting_id is a DB-generated column: intentionally NOT mapped.


  @Column({ type: 'int', nullable: true })
  slip_generated_by?: number | null;

  @Column({ type: 'datetime', precision: 6, nullable: true })
  slip_generated_at?: Date | null;
}