import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { StiPaymentGroup } from './sti-payment-group.entity';

@Entity({ name: 'sti_payment_group_items' })
@Index(['groupId'])
@Index(['expenseId'])
@Index(['stiExpenseDetailsId'])
export class StiPaymentGroupItem {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'group_id', type: 'int' })
  groupId: number;

  @Column({ name: 'expense_id', type: 'bigint' })
  expenseId: number;

  @Column({ name: 'sti_expense_details_id', type: 'bigint' })
  stiExpenseDetailsId: number;

  @Column({ name: 'expense_no', type: 'varchar', length: 100 })
  expenseNo: string;

  @Column({ name: 'sales_invoice_no', type: 'varchar', length: 100, nullable: true })
  salesInvoiceNo: string | null;

  @Column({ name: 'contact_person_name', type: 'varchar', length: 255, nullable: true })
  contactPersonName: string | null;

  @Column({ name: 'expense_type', type: 'varchar', length: 100, nullable: true })
  expenseType: string | null;

  /**
   * Editable merged amount for this group item.
   * This is the amount that must be used for allocation calculations
   * (NOT sti_expense_details.expense_amount).
   */
  @Column({
    name: 'amount',
    type: 'decimal',
    precision: 19,
    scale: 2,
    default: 0,
  })
  amount: number;

  @CreateDateColumn({ name: 'created_at', nullable: true })
  createdAt: Date | null;

  @ManyToOne(() => StiPaymentGroup, (group) => group.items, {
    createForeignKeyConstraints: false,
  })
  @JoinColumn({ name: 'group_id' })
  group: StiPaymentGroup;
}