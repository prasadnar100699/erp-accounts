// src/modules/accounting/integration/purchase/entities/payment-waiting.entity.ts
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
} from 'typeorm';

@Entity('payment_waiting_list')
export class PaymentWaiting {

  @PrimaryGeneratedColumn()
  payment_waiting_id: number;

  @Column({ nullable: true })
  against_type: string;

  @Column('decimal', { precision: 19, scale: 2, nullable: true })
  amount_need_to_pay: number;

  @Column({ nullable: true })
  bank_key: number;

  @Column({ nullable: true })
  company_key: number;

  @Column({ nullable: true })
  supplier_key: number;

  @Column({ nullable: true })
  invoice_number: string;

  @Column({ type: 'datetime', nullable: true })
  invoice_date: Date;

  @Column('decimal', { precision: 19, scale: 2, nullable: true })
  total_amount: number;

  @Column('decimal', { precision: 19, scale: 2, nullable: true })
  partial_paid_amount: number;

  @Column('decimal', { precision: 19, scale: 2, nullable: true })
  credit_amount: number;

  @Column('decimal', { precision: 19, scale: 2, nullable: true })
  tax_amount: number;

  @Column({ nullable: true })
  payment_status: string;

  @Column({ nullable: true })
  status: string;

  @Column({ nullable: true })
  swift_copy_id: string;

  @Column({ nullable: true })
  pending_by: string;

  @Column({ nullable: true })
  reason: string;

  @Column({ nullable: true })
  currency_key: number;

  @Column({ nullable: true })
  forwarding_agent_key: number;

  @Column({ nullable: true })
  department_key: number;

  @Column({ nullable: true })
  category: string;

  @Column({ type: 'datetime', nullable: true })
  created_at: Date;

  @Column({ type: 'datetime', nullable: true })
  updated_at: Date;
}