import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity({ name: 'party_opening_balance_history' })
@Index('idx_party_opening_party', ['companyKey', 'partyType', 'partyId'])
@Index('idx_party_opening_journal', ['journalEntryId'])
@Index('idx_party_opening_period', ['companyKey', 'fiscalPeriodId'])
export class PartyOpeningBalanceHistory {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: string;

  @Column({ name: 'company_key', type: 'varchar', length: 50 })
  companyKey!: string;

  @Column({ name: 'party_type', type: 'enum', enum: ['CUSTOMER', 'SUPPLIER'] })
  partyType!: 'CUSTOMER' | 'SUPPLIER';

  @Column({ name: 'party_id', type: 'bigint' })
  partyId!: string;

  @Column({ name: 'coa_account_id', type: 'int' })
  coaAccountId!: number;

  @Column({ name: 'fiscal_period_id', type: 'int' })
  fiscalPeriodId!: number;

  @Column({ name: 'opening_debit', type: 'decimal', precision: 18, scale: 2, default: 0 })
  openingDebit!: string;

  @Column({ name: 'opening_credit', type: 'decimal', precision: 18, scale: 2, default: 0 })
  openingCredit!: string;

  @Column({ name: 'journal_entry_id', type: 'bigint', nullable: true })
  journalEntryId?: string | null;

  @Column({ name: 'effective_date', type: 'date' })
  effectiveDate!: string;

  @Column({
    name: 'operation_status',
    type: 'enum',
    enum: ['POSTED', 'UNPOSTED', 'REVERSED', 'CANCELLED'],
    default: 'POSTED',
  })
  operationStatus!: 'POSTED' | 'UNPOSTED' | 'REVERSED' | 'CANCELLED';

  @Column({ name: 'revision_no', type: 'int', default: 1 })
  revisionNo!: number;

  @Column({ name: 'created_by', type: 'bigint', nullable: true })
  createdBy?: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime' })
  createdAt!: Date;
}
