import { Entity, PrimaryGeneratedColumn, Column } from 'typeorm';

@Entity({ name: 'payment_waiting_list' })
export class PaymentWaitingList {
  @PrimaryGeneratedColumn({ type: 'bigint', name: 'payment_waiting_id' })
  payment_waiting_id: number;

  @Column({ varchar: true, length: 255, nullable: true } as any)
  against_type: string | null;

  @Column({ decimal: true, precision: 19, scale: 2, nullable: true } as any)
  amount_need_to_pay: number | null;

  @Column({ type: 'bigint', nullable: true })
  bank_key: number | null;

  @Column({ name: 'can_hold', type: 'boolean', nullable: true })
  can_hold: boolean | null;

  @Column({ type: 'bigint', nullable: true })
  company_key: number | null;

  @Column({ datetime: true, nullable: true } as any)
  created_at: Date | null;

  @Column({ decimal: true, precision: 19, scale: 2, nullable: true } as any)
  credit_amount: number | null;

  @Column({ name: 'deleted', type: 'boolean', nullable: true })
  deleted: boolean | null;

  @Column({ datetime: true, nullable: true } as any)
  invoice_date: Date | null;

  @Column({ varchar: true, length: 255, nullable: true } as any)
  invoice_number: string | null;

  @Column({ varchar: true, length: 255, nullable: true } as any)
  license_number: string | null;

  @Column({ varchar: true, length: 255, nullable: true } as any)
  order_for: string | null;

  @Column({ decimal: true, precision: 19, scale: 2, nullable: true } as any)
  partial_paid_amount: number | null;

  @Column({ varchar: true, length: 255, nullable: true } as any)
  payment_terms: string | null;

  @Column({ varchar: true, length: 255, nullable: true } as any)
  remark: string | null;

  @Column({ varchar: true, length: 255, nullable: true } as any)
  status: string | null;

  @Column({ type: 'bigint', nullable: true })
  supplier_key: number | null;

  @Column({ varchar: true, length: 255, nullable: true } as any)
  swift_copy_id: string | null;

  @Column({ decimal: true, precision: 19, scale: 2, nullable: true } as any)
  total_amount: number | null;

  @Column({ datetime: true, nullable: true } as any)
  updated_at: Date | null;

  @Column({ type: 'bigint', nullable: true })
  user_id: number | null;

  @Column({ varchar: true, length: 50, nullable: true } as any)
  payment_status: string | null;

  @Column({ type: 'bigint', nullable: true })
  forwarding_agent_key: number | null;

  @Column({ varchar: true, length: 255, nullable: true } as any)
  pending_by: string | null;

  @Column({ varchar: true, length: 255, nullable: true } as any)
  reason: string | null;

  @Column({ date: true, nullable: true } as any)
  swift_copy_updated_date: Date | null;

  @Column({ decimal: true, precision: 19, scale: 2, nullable: true } as any)
  tax_amount: number | null;

  @Column({ type: 'bigint', nullable: true })
  currency_key: number | null;

  @Column({ name: 'send_for_approval', type: 'boolean', nullable: true })
  send_for_approval: boolean | null;

  @Column({ type: 'bigint', nullable: true })
  department_key: number | null;

  @Column({ varchar: true, length: 255, nullable: true } as any)
  category: string | null;

  @Column({ name: 'merged', type: 'boolean', nullable: true })
  merged: boolean | null;

  @Column({ type: 'bigint', nullable: true })
  merged_parent_id: number | null;
}