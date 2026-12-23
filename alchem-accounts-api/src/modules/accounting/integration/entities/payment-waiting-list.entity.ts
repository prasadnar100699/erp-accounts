import { Entity, PrimaryGeneratedColumn, Column } from 'typeorm';

const bitBool = {
  from: (v: Buffer | number | null) => (v == null ? null : Buffer.isBuffer(v) ? v[0] === 1 : v === 1),
  to: (v: boolean | null) => (v == null ? v : v ? 1 : 0),
};

@Entity({ name: 'payment_waiting_list' })
export class PaymentWaitingList {
  @PrimaryGeneratedColumn({ type: 'bigint', name: 'payment_waiting_id' })
  payment_waiting_id: number;

  @Column({ type: 'varchar', length: 255, nullable: true })
  against_type: string | null;

  @Column({ type: 'decimal', precision: 19, scale: 2, nullable: true })
  amount_need_to_pay: number | null;

  @Column({ type: 'bigint', nullable: true })
  bank_key: number | null;

  @Column({ name: 'can_hold', type: 'boolean', nullable: true })
  can_hold: boolean | null;

  @Column({ type: 'bigint', nullable: true })
  company_key: number | null;

  @Column({ type: 'datetime', nullable: true })
  created_at: Date | null;

  @Column({ type: 'decimal', precision: 19, scale: 2, nullable: true })
  credit_amount: number | null;

  @Column({ name: 'deleted', type: 'boolean', nullable: true })
  deleted: boolean | null;

  @Column({ type: 'datetime', nullable: true })
  invoice_date: Date | null;

  @Column({ type: 'datetime', nullable: true })
  payment_date: Date | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  sent_to_bank: string | null;

  @Column({ type: 'datetime', nullable: true })
  sent_to_bank_date: Date | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  invoice_number: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  license_number: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  order_for: string | null;

  @Column({ type: 'decimal', precision: 19, scale: 2, nullable: true })
  partial_paid_amount: number | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  payment_terms: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  remark: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  status: string | null;

  @Column({ type: 'bigint', nullable: true })
  supplier_key: number | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  swift_copy_id: string | null;

  @Column({ type: 'decimal', precision: 19, scale: 2, nullable: true })
  total_amount: number | null;

  @Column({ type: 'datetime', nullable: true })
  updated_at: Date | null;

  @Column({ type: 'bigint', nullable: true })
  user_id: number | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  payment_status: string | null;

  @Column({ type: 'bigint', nullable: true })
  forwarding_agent_key: number | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  pending_by: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  reason: string | null;

  @Column({ type: 'datetime', nullable: true })
  swift_copy_updated_date: Date | null;

  @Column({ type: 'decimal', precision: 19, scale: 2, nullable: true })
  tax_amount: number | null;

  @Column({ type: 'bigint', nullable: true })
  currency_key: number | null;

  @Column({ name: 'send_for_approval', type: 'boolean', nullable: true })
  send_for_approval: boolean | null;

  @Column({ type: 'bigint', nullable: true })
  department_key: number | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  category: string | null;

  @Column({ name: 'merged', type: 'boolean', nullable: true })
  merged: boolean | null;

  @Column({ type: 'bigint', nullable: true })
  merged_parent_id: number | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  bank_reference_no: string | null;

  @Column({ type: 'bit', width: 1, name: 'ovp_sent_to_bank', default: () => "b'0'", transformer: bitBool })
  ovp_sent_to_bank: boolean;

  @Column({ type: 'date', nullable: true }) ovp_sent_date: string | null;
  @Column({ type: 'varchar', length: 30, nullable: true, default: 'PENDING' }) bank_status: string | null;
  @Column({ type: 'text', nullable: true }) bank_rejection_reason: string | null;
  @Column({ type: 'datetime', nullable: true }) bank_rejected_at: Date | null;
  @Column({ type: 'bigint', nullable: true }) bank_rejected_by: string | null;
}