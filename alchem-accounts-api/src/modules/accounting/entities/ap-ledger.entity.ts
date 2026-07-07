import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';

@Entity('ap_ledger')
export class ApLedger {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: string; // Bigint values are handled as strings in JS/TS to avoid precision loss

  @Column({ name: 'supplier_key', type: 'int' })
  supplierKey: number;

  @Column({ name: 'company_key', type: 'varchar', length: 50 })
  companyKey: string;

  @Column({ name: 'entry_date', type: 'date' })
  entryDate: string | Date;

  @Column({ type: 'varchar', length: 255, nullable: true })
  particulars: string | null;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'decimal', precision: 19, scale: 4, default: '0.0000' })
  debit: string; // TypeORM maps decimals to strings to preserve floating-point accuracy

  @Column({ type: 'decimal', precision: 19, scale: 4, default: '0.0000' })
  credit: string;

  @Column({ name: 'running_balance', type: 'decimal', precision: 19, scale: 4, nullable: true })
  runningBalance: string | null;

  @Column({
    name: 'source_type',
    type: 'enum',
    enum: ['INVOICE', 'PAYMENT', 'ADJUSTMENT'],
  })
  sourceType: 'INVOICE' | 'PAYMENT' | 'ADJUSTMENT';

  @Column({ name: 'source_id', type: 'bigint', nullable: true })
  sourceId: string | null;

  @Column({ name: 'fiscal_period_id', type: 'int', nullable: true })
  fiscalPeriodId: number | null;

  @CreateDateColumn({
    name: 'created_at',
    type: 'datetime',
    default: () => 'CURRENT_TIMESTAMP',
  })
  createdAt: Date;
}