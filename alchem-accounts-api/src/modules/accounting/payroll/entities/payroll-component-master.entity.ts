import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

@Entity({ name: 'payroll_component_master' })
@Index('uq_payroll_component_company_source', ['company_key', 'source_table', 'source_column'], { unique: true })
export class PayrollComponentMaster {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id: string;

  @Column({ type: 'bigint', unsigned: true })
  company_key: string;

  @Column({ type: 'varchar', length: 100 })
  component_code: string;

  @Column({ type: 'varchar', length: 150 })
  component_name: string;

  @Column({ type: 'varchar', length: 100 })
  source_table: string;

  @Column({ type: 'varchar', length: 100 })
  source_column: string;

  @Column({ type: 'varchar', length: 40 })
  component_category: string;

  @Column({ type: 'varchar', length: 30, default: 'DIRECT' })
  calculation_type: string;

  @Column({ type: 'tinyint', width: 1, default: 0 })
  employee_level: boolean;

  @Column({ type: 'tinyint', width: 1, default: 1 })
  is_active: boolean;

  @Column({ type: 'varchar', length: 30, default: 'REGISTERED' })
  discovery_status: string;

  @Column({ type: 'bigint', unsigned: true, nullable: true })
  created_by: string | null;

  @CreateDateColumn({ type: 'timestamp', precision: 0, default: () => 'CURRENT_TIMESTAMP' })
  created_at: Date;

  @UpdateDateColumn({
    type: 'timestamp',
    precision: 0,
    default: () => 'CURRENT_TIMESTAMP',
    onUpdate: 'CURRENT_TIMESTAMP',
  })
  updated_at: Date;
}
