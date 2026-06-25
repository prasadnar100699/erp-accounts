// src/modules/accounting/entities/ar-debtor-account.entity.ts
import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
// Corrected relative path and class name
import { ChartOfAccount } from './coa.entity';

@Entity({ name: 'ar_debtor_account' })
export class ARDebtorAccount {
  @PrimaryGeneratedColumn({ type: 'bigint', name: 'id' })
  id: string;

  @Index('IDX_ar_debtor_account_client_id')
  @Column({ type: 'bigint', name: 'client_id', nullable: false })
  clientId: string;

  @Index('IDX_ar_debtor_account_company_key')
  @Column({ type: 'varchar', length: 50, name: 'company_key', nullable: false })
  companyKey: string;

  @Column({ type: 'decimal', precision: 19, scale: 4, name: 'credit_limit', nullable: true, default: null })
  creditLimit: string | null;

  @Column({ type: 'int', name: 'credit_period', nullable: true, default: null })
  creditPeriod: number | null;

  @Column({ type: 'decimal', precision: 19, scale: 4, name: 'total_debit', nullable: true, default: '0.0000' })
  totalDebit: string | null;

  @Column({ type: 'decimal', precision: 19, scale: 4, name: 'total_credit', nullable: true, default: '0.0000' })
  totalCredit: string | null;

  @Column({ type: 'decimal', precision: 19, scale: 4, name: 'outstanding_amount', nullable: true, default: '0.0000' })
  outstandingAmount: string | null;

  @Column({ type: 'decimal', precision: 19, scale: 4, name: 'advance_amount', nullable: true, default: '0.0000' })
  advanceAmount: string | null;

  @Column({ type: 'decimal', precision: 19, scale: 4, name: 'on_account_amount', nullable: true, default: '0.0000' })
  onAccountAmount: string | null;

  @Column({ type: 'decimal', precision: 19, scale: 4, name: 'unallocated_amount', nullable: true, default: '0.0000' })
  unallocatedAmount: string | null;

  @Column({ type: 'date', name: 'last_payment_date', nullable: true, default: null })
  lastPaymentDate: string | null;

  @Column({ type: 'date', name: 'last_invoice_date', nullable: true, default: null })
  lastInvoiceDate: string | null;

  @Column({ type: 'enum', enum: ['ACTIVE', 'ON_HOLD', 'BLOCKED'], name: 'status', nullable: false, default: 'ACTIVE' })
  status: 'ACTIVE' | 'ON_HOLD' | 'BLOCKED';

  @Index('IDX_ar_debtor_account_ledger_account_id')
  @Column({ type: 'int', name: 'ledger_account_id', nullable: true, default: null })
  ledgerAccountId: number | null;

  @CreateDateColumn({ type: 'datetime', name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'datetime', name: 'updated_at' })
  updatedAt: Date;

  // Swapped CoaEntity -> ChartOfAccount
  @ManyToOne(() => ChartOfAccount, { eager: false, cascade: false })
  @JoinColumn({ name: 'ledger_account_id' })
  chartOfAccount: ChartOfAccount | null;
}