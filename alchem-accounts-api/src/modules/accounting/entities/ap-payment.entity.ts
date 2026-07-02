import { Entity, PrimaryGeneratedColumn, Column } from 'typeorm';

@Entity('ap_payments')
export class ApPayment {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int', nullable: true })
  fiscal_period_id: number | null;

  @Column({ type: 'int', nullable: true })
  supplier_key: number | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  invoice_number: string | null;

  @Column({ type: 'timestamp', nullable: true })
  created_at: Date | null;

  @Column({ type: 'int', nullable: true })
  bank_id: number | null;

  @Column({ type: 'int', nullable: true })
  ledger_account_id: number | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  payment_mode: string | null;

  @Column({ type: 'decimal', precision: 18, scale: 2, nullable: true })
  amount_need_to_pay: number | null;

  // currency is not stored on ap_payments in this schema;
  // the API falls back to INR when missing.
  currency?: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  payment_status: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  slip_path: string | null;
}
