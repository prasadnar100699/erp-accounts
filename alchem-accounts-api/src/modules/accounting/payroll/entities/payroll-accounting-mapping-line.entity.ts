import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'payroll_accounting_mapping_line' })
@Index('idx_payroll_mapping_line_mapping', ['mapping_id'])
@Index('idx_payroll_mapping_line_component', ['component_id'])
export class PayrollAccountingMappingLine {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id: string;

  @Column({ type: 'bigint', unsigned: true })
  mapping_id: string;

  @Column({ type: 'bigint', unsigned: true })
  component_id: string;

  @Column({ type: 'bigint', unsigned: true })
  ledger_id: string;

  @Column({ type: 'varchar', length: 10 })
  posting_side: 'DEBIT' | 'CREDIT';

  @Column({ type: 'varchar', length: 20, default: 'DIRECT' })
  amount_rule: string;

  @Column({ type: 'decimal', precision: 18, scale: 6, nullable: true })
  percentage: string | null;

  @Column({ type: 'text', nullable: true })
  formula_expression: string | null;

  @Column({ type: 'tinyint', width: 1, default: 0 })
  employee_ledger_required: boolean;

  @Column({ type: 'varchar', length: 500, nullable: true })
  narration: string | null;

  @Column({ type: 'int', default: 0 })
  sequence_no: number;

  @Column({ type: 'tinyint', width: 1, default: 1 })
  is_active: boolean;
}
