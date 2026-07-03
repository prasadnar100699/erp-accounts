import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
} from 'typeorm';

@Entity('ap_invoice_state')
export class ApInvoiceState {
  @PrimaryGeneratedColumn('increment')
  id!: number;

  @Column()
  source_invoice_id!: number;

  @Column()
  supplier_key!: number;

  @Column({ nullable: true })
  invoice_number?: string;

  @Column({ type: 'date', nullable: true })
  invoice_date?: Date;

  @Column()
  currency_code!: string;

  @Column('decimal', { precision: 18, scale: 2, nullable: true })
  total_amount?: number;

  @Column('decimal', { precision: 18, scale: 2, nullable: true })
  outstanding_amount?: number;

  @Column('decimal', { precision: 18, scale: 6, nullable: true })
  exchange_rate?: number;

  @Column('decimal', { precision: 18, scale: 6, nullable: true })
  invoice_fx_rate?: number;

  @Column('decimal', { precision: 18, scale: 6, nullable: true })
  payment_fx_rate?: number;

  @Column({ type: 'date', nullable: true })
  payment_date?: Date;

  @Column('decimal', { precision: 18, scale: 2, nullable: true })
  base_outstanding?: number;

  @Column('decimal', { precision: 18, scale: 6, nullable: true })
  last_revaluated_rate?: number;

  @Column({ type: 'date', nullable: true })
  last_revaluated_at?: Date;

  @Column({ default: 'OPEN' })
  status!: string;

  @Column({
    type: 'datetime',
    default: () => 'CURRENT_TIMESTAMP',
  })
  created_at!: Date;

  @Column({
    type: 'datetime',
    default: () => 'CURRENT_TIMESTAMP',
    onUpdate: 'CURRENT_TIMESTAMP',
  })
  updated_at!: Date;

  @Column('decimal', {
    precision: 18,
    scale: 2,
    default: 0,
  })
  book_value!: number;

  @Column('decimal', {
    precision: 18,
    scale: 2,
    default: 0,
  })
  realized_fx_total!: number;

  @Column('decimal', {
    precision: 18,
    scale: 2,
    nullable: true,
  })
  last_revaluated_base?: number;

  @Column({
    default: 'N',
  })
  is_closed!: string;

  @Column({
    nullable: true,
  })
  company_key?: number;
}