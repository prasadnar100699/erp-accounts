import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { StiCashierPaymentGroup } from './sti-cashier-payment-group.entity';

@Entity({ name: 'sti_cashier_payment_group_items' })
@Index(['groupId'])
@Index(['salesStiInvoiceId'], { unique: true })
export class StiCashierPaymentGroupItem {
  @PrimaryGeneratedColumn() id: number;
  @Column({ name: 'group_id', type: 'bigint' }) groupId: number;
  @Column({ name: 'sales_sti_invoice_id', type: 'bigint' }) salesStiInvoiceId: number;
  @Column({ name: 'sti_invoice_no', type: 'varchar', length: 100 }) stiInvoiceNo: string;
  @Column({ name: 'sales_invoice_id', type: 'bigint', nullable: true }) salesInvoiceId: number | null;
  @Column({ name: 'original_amount', type: 'decimal', precision: 19, scale: 2 }) originalAmount: string;
  @Column({ name: 'payable_amount', type: 'decimal', precision: 19, scale: 2 }) payableAmount: string;
  @Column({ name: 'created_at', type: 'datetime', default: () => 'CURRENT_TIMESTAMP' }) createdAt: Date;
  @ManyToOne(() => StiCashierPaymentGroup, (group) => group.items, { createForeignKeyConstraints: false })
  @JoinColumn({ name: 'group_id' }) group: StiCashierPaymentGroup;
}
