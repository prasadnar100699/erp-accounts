// src/modules/accounting/entities/ap-supplier-account.entity.ts
import {
  Entity,
  Column,
  PrimaryColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

@Entity({ name: 'ap_supplier_account' })
export class ApSupplierAccount {
  @PrimaryColumn({ type: 'int', name: 'supplier_key' })
  supplierKey: number;

  @Index('IDX_ap_supplier_account_company_key')
  @Column({ type: 'varchar', length: 50, name: 'company_key', nullable: false })
  companyKey: string;

  @Index('IDX_ap_supplier_account_outstanding_amount')
  @Column({ type: 'decimal', precision: 19, scale: 4, name: 'outstanding_amount', nullable: false, default: '0.0000' })
  outstandingAmount: string;

  @Column({ type: 'decimal', precision: 19, scale: 4, name: 'on_account_amount', nullable: false, default: '0.0000' })
  onAccountAmount: string;

  @Column({ type: 'decimal', precision: 19, scale: 4, name: 'advance_amount', nullable: false, default: '0.0000' })
  advanceAmount: string;

  @Column({ type: 'decimal', precision: 19, scale: 4, name: 'unallocated_amount', nullable: false, default: '0.0000' })
  unallocatedAmount: string;

  @Column({ type: 'datetime', name: 'last_payment_date', nullable: true, default: null })
  lastPaymentDate: Date | null;

  @CreateDateColumn({ type: 'datetime', name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'datetime', name: 'updated_at' })
  updatedAt: Date;
}