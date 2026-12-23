import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm';

/** Canonical company-scoped mapping between a party master and its COA ledger. */
@Entity({ name: 'party_coa_mapping' })
@Index('UQ_party_coa_mapping_party', ['companyKey', 'partyType', 'partyId'], { unique: true })
@Index('UQ_party_coa_mapping_ledger', ['companyKey', 'coaAccountId'], { unique: true })
export class PartyCoaMapping {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: string;

  @Column({ name: 'company_key', type: 'varchar', length: 50 })
  companyKey: string;

  @Column({ name: 'party_type', type: 'enum', enum: ['CUSTOMER', 'SUPPLIER'] })
  partyType: 'CUSTOMER' | 'SUPPLIER';

  @Column({ name: 'party_id', type: 'bigint' })
  partyId: string;

  @Column({ name: 'coa_account_id', type: 'int' })
  coaAccountId: number;

  @Column({ name: 'is_active', type: 'tinyint', default: 1 })
  isActive: boolean;

  @Column({ name: 'created_by', type: 'bigint', nullable: true })
  createdBy?: string;

  @Column({ name: 'updated_by', type: 'bigint', nullable: true })
  updatedBy?: string;

  @CreateDateColumn({ name: 'created_at', type: 'datetime' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime' })
  updatedAt: Date;
}
