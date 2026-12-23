import { Column, CreateDateColumn, Entity, Index, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { StiCashierPaymentGroupItem } from './sti-cashier-payment-group-item.entity';

@Entity({ name: 'sti_cashier_payment_groups' })
@Index(['companyKey', 'clientId', 'contactPersonId'])
@Index(['status'])
@Index('uq_sti_cashier_group_voucher_journal', ['voucherJournalId'], { unique: true })
export class StiCashierPaymentGroup {
  @PrimaryGeneratedColumn() id: number;
  @Column({ name: 'group_no', type: 'varchar', length: 40, unique: true }) groupNo: string;
  @Column({ name: 'company_key', type: 'bigint' }) companyKey: number;
  @Column({ name: 'client_id', type: 'bigint' }) clientId: number;
  @Column({ name: 'client_name', type: 'varchar', length: 255, nullable: true }) clientName: string | null;
  @Column({ name: 'contact_person_id', type: 'bigint' }) contactPersonId: number;
  @Column({ name: 'contact_person_name', type: 'varchar', length: 255, nullable: true }) contactPersonName: string | null;
  @Column({ name: 'invoice_count', type: 'int', default: 0 }) invoiceCount: number;
  @Column({ name: 'total_original_amount', type: 'decimal', precision: 19, scale: 2, default: 0 }) totalOriginalAmount: string;
  @Column({ name: 'total_payable_amount', type: 'decimal', precision: 19, scale: 2, default: 0 }) totalPayableAmount: string;
  @Column({ name: 'payment_date', type: 'datetime', nullable: true }) paymentDate: Date | null;
  @Column({ name: 'paid_by', type: 'bigint', nullable: true }) paidBy: number | null;
  @Column({ name: 'paid_by_name', type: 'varchar', length: 255, nullable: true }) paidByName: string | null;
  @Column({ name: 'status', type: 'varchar', length: 20, default: 'DRAFT' }) status: 'DRAFT' | 'PAID' | 'VOID';
  @Column({ name: 'narration', type: 'text', nullable: true }) narration: string | null;
  @Column({ name: 'voucher_journal_id', type: 'bigint', nullable: true }) voucherJournalId: number | null;
  @Column({ name: 'voucher_number', type: 'varchar', length: 60, nullable: true }) voucherNumber: string | null;
  @Column({ name: 'voucher_posted_at', type: 'datetime', nullable: true }) voucherPostedAt: Date | null;
  @Column({ name: 'voucher_posted_by', type: 'bigint', nullable: true }) voucherPostedBy: number | null;
  @Column({ name: 'voucher_posted_by_name', type: 'varchar', length: 255, nullable: true }) voucherPostedByName: string | null;
  @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
  @OneToMany(() => StiCashierPaymentGroupItem, (item) => item.group) items: StiCashierPaymentGroupItem[];
}
