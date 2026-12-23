// src/modules/accounting/entities/supplier-coa-mapping.entity.ts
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
import { ChartOfAccount } from './coa.entity';

/**
 * A supplier may have one payable ledger PER COMPANY.
 *
 * Do not put unique:true on supplierKey alone: that incorrectly makes the
 * supplier global across all companies and prevents company-scoped mappings.
 */
@Entity({ name: 'supplier_coa_mapping' })
@Index(
  'uq_supplier_coa_mapping_supplier_company',
  ['supplierKey', 'companyKey'],
  { unique: true },
)
export class SupplierCoaMapping {
  @PrimaryGeneratedColumn({ type: 'bigint', name: 'id' })
  id: string;

  @Column({ type: 'int', name: 'supplier_key', nullable: false })
  supplierKey: number;

  @Index('IDX_supplier_coa_mapping_coa_account_id')
  @Column({ type: 'int', name: 'coa_account_id', nullable: false })
  coaAccountId: number;

  @Index('IDX_supplier_coa_mapping_company_key')
  @Column({ type: 'varchar', length: 50, name: 'company_key', nullable: false })
  companyKey: string;

  @CreateDateColumn({ type: 'datetime', name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'datetime', name: 'updated_at' })
  updatedAt: Date;

  @ManyToOne(() => ChartOfAccount, { eager: false, cascade: false })
  @JoinColumn({ name: 'coa_account_id' })
  chartOfAccount: ChartOfAccount;
}
