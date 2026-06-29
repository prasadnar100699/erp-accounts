import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn } from 'typeorm';
import { ARReceipt } from './ar-receipt.entity';

@Entity('ar_receipt_allocation')
export class ARReceiptAllocation {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  receipt_id: number;

  @Column()
  invoice_state_id: number;

  @Column({ type: 'decimal', precision: 19, scale: 4 })
  allocated_amount: number;

  @Column({ nullable: true })
  fiscal_period_id?: number;

  @ManyToOne(() => ARReceipt, receipt => receipt.allocations)
  @JoinColumn({ name: 'receipt_id' })
  receipt: ARReceipt;
}