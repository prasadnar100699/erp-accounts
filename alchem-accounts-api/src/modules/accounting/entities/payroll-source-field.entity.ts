import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('payroll_source_field_registry')
@Index(['companyKey', 'sourceSchema', 'sourceTable', 'sourceField'], { unique: true })
export class PayrollSourceField {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: number;

  @Column({ name: 'company_key', type: 'bigint', unsigned: true })
  companyKey!: number;

  @Column({ name: 'source_schema', length: 128 })
  sourceSchema!: string;

  @Column({ name: 'source_table', length: 128 })
  sourceTable!: string;

  @Column({ name: 'source_field', length: 128 })
  sourceField!: string;

  @Column({ name: 'data_type', length: 64 })
  dataType!: string;

  @Column({ name: 'column_type', type: 'varchar', length: 128, nullable: true })
  columnType!: string | null;

  @Column({ name: 'is_nullable', type: 'tinyint', default: 1 })
  isNullable!: boolean;

  @Column({ name: 'is_numeric_candidate', type: 'tinyint', default: 0 })
  isNumericCandidate!: boolean;

  @Column({ name: 'component_name', type: 'varchar', length: 150, nullable: true })
  componentName!: string | null;

  @Column({ name: 'component_type', type: 'varchar', length: 40, nullable: true })
  componentType!: string | null;

  @Column({ length: 32, default: 'DISCOVERED' })
  status!: string;

  @Column({ name: 'first_discovered_at', type: 'datetime' })
  firstDiscoveredAt!: Date;

  @Column({ name: 'last_discovered_at', type: 'datetime' })
  lastDiscoveredAt!: Date;

  @Column({ name: 'reviewed_by', type: 'bigint', unsigned: true, nullable: true })
  reviewedBy!: number | null;

  @Column({ name: 'reviewed_at', type: 'datetime', nullable: true })
  reviewedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime' })
  updatedAt!: Date;
}
