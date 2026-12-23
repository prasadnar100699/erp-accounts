import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('exoneration_accounting')
@Index('uq_exoneration_accounting_exoneration', ['exoneration_id'], {
  unique: true,
})
@Index('idx_exoneration_accounting_company', ['company_key'])
export class ExonerationAccounting {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id: number;

  @Column({ type: 'bigint' })
  exoneration_id: number;

  @Column({ type: 'int', nullable: true })
  company_key: number | null;

  @Column({ type: 'bigint', nullable: true })
  expense_journal_entry_id: number | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  expense_voucher_number: string | null;

  @Column({ type: 'datetime', nullable: true })
  expense_booked_at: Date | null;

  @Column({ type: 'bigint', nullable: true })
  payment_id: number | null;

  @Column({ type: 'bigint', nullable: true })
  payment_journal_entry_id: number | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  payment_voucher_number: string | null;

  @Column({ type: 'datetime', nullable: true })
  payment_booked_at: Date | null;

  @CreateDateColumn({
    type: 'datetime',
    precision: 0,
    default: () => 'CURRENT_TIMESTAMP',
  })
  created_at: Date;

  @UpdateDateColumn({
    type: 'datetime',
    precision: 0,
    default: () => 'CURRENT_TIMESTAMP',
    onUpdate: 'CURRENT_TIMESTAMP',
  })
  updated_at: Date;
}
