import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'payroll_accounting_posting_line' })
@Index('idx_payroll_posting_line_posting', ['posting_id'])
@Index('idx_payroll_posting_line_component', ['component_id'])
export class PayrollAccountingPostingLine {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id: string;

  @Column({ type: 'bigint', unsigned: true })
  posting_id: string;

  @Column({ type: 'bigint', unsigned: true, nullable: true })
  mapping_line_id: string | null;

  @Column({ type: 'bigint', unsigned: true, nullable: true })
  component_id: string | null;

  @Column({ type: 'varchar', length: 100 })
  source_table: string;

  @Column({ type: 'varchar', length: 100 })
  source_column: string;

  @Column({ type: 'decimal', precision: 20, scale: 4, default: 0 })
  source_amount: string;

  @Column({ type: 'bigint', unsigned: true })
  ledger_id: string;

  @Column({ type: 'bigint', unsigned: true, nullable: true })
  employee_id: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  employee_code: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  employee_name: string | null;

  @Column({ type: 'decimal', precision: 20, scale: 4, default: 0 })
  debit_amount: string;

  @Column({ type: 'decimal', precision: 20, scale: 4, default: 0 })
  credit_amount: string;

  @Column({ type: 'varchar', length: 500, nullable: true })
  narration: string | null;
}
