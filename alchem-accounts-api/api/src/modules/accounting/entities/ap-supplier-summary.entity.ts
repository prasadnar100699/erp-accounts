import { Entity, PrimaryGeneratedColumn, Column } from 'typeorm';

@Entity('ap_supplier_summary')
export class ApSupplierSummary {
  @PrimaryGeneratedColumn({ type: 'int', name: 'supplier_key' })
  supplier_key: number;

  @Column({ type: 'varchar', length: 50, nullable: false })
  company_key: string;

  @Column({
    type: 'decimal',
    precision: 19,
    scale: 4,
    default: '0.0000',
    nullable: false,
  })
  total_outstanding: string;

  @Column({
    type: 'decimal',
    precision: 19,
    scale: 4,
    default: '0.0000',
    nullable: false,
  })
  total_in_process: string;

  @Column({ type: 'date', nullable: true })
  last_payment_date: Date | null;

  @Column({
    type: 'decimal',
    precision: 19,
    scale: 4,
    default: '0.0000',
    nullable: false,
  })
  last_payment_amount: string;

  @Column({ type: 'datetime', nullable: true })
  updated_at: Date | null;
}