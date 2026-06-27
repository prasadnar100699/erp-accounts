import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

@Entity('ar_invoice_state')
export class ARInvoiceState {
  @PrimaryGeneratedColumn({
    name: 'invoice_state_id',
    type: 'bigint',
  })
  invoice_state_id: number;

  @Index({ unique: true })
  @Column({
    type: 'bigint',
  })
  source_invoice_id: number;

  @Index()
  @Column({
    length: 50,
  })
  invoice_no: string;

  @Index()
  @Column({
    type: 'date',
  })
  invoice_date: Date;

  @Index()
  @Column({
    type: 'date',
  })
  due_date: Date;

  @Index()
  @Column({
    type: 'bigint',
  })
  client_id: number;

  @Index()
  @Column({
    length: 50,
  })
  company_key: string;

  @Column({
    type: 'decimal',
    precision: 15,
    scale: 2,
  })
  invoice_amount: number;

  @Column({
    type: 'decimal',
    precision: 15,
    scale: 2,
    default: 0,
  })
  received_amount: number;

  @Index()
  @Column({
    type: 'decimal',
    precision: 15,
    scale: 2,
  })
  outstanding_amount: number;

  @Index()
  @Column({
    length: 20,
  })
  payment_status: string;

  @Column({
    length: 3,
    default: 'USD',
  })
  currency_code: string;

  @Column({
    type: 'decimal',
    precision: 10,
    scale: 6,
    default: 1,
  })
  exchange_rate: number;

  @Column({
    type: 'decimal',
    precision: 15,
    scale: 2,
  })
  base_amount: number;

  @Column({
    type: 'decimal',
    precision: 15,
    scale: 2,
  })
  base_outstanding: number;

  @Column({
    default: false,
  })
  gl_posted: boolean;

  @CreateDateColumn({
    type: 'datetime',
  })
  created_at: Date;

  @UpdateDateColumn({
    type: 'datetime',
  })
  updated_at: Date;

  @Column({
    type: 'datetime',
    nullable: true,
  })
  last_receipt_date?: Date;

  @Column({
    type: 'text',
    nullable: true,
  })
  notes?: string;

  @Column({
    type: 'decimal',
    precision: 18,
    scale: 2,
    nullable: true,
    default: 0,
  })
  book_value?: number;
}