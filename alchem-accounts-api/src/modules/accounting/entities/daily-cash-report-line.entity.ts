
import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';

import { DailyCashReport } from './daily-cash-report.entity';

const decimalTransformer = {
  to: (value: number) => value,
  from: (value: string | null) =>
    value == null ? 0 : Number(value),
};

export type CashTransactionDirection = 'IN' | 'OUT';

@Entity('daily_cash_report_lines')
@Unique('uq_daily_cash_report_transaction', [
  'reportId',
  'cashTransactionId',
])
@Index('idx_daily_cash_report_lines_transaction', ['cashTransactionId'])
export class DailyCashReportLine {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id: string;

  @Column({ name: 'report_id', type: 'bigint', unsigned: true })
  reportId: string;

  @ManyToOne(
    () => DailyCashReport,
    (report) => report.lines,
    { onDelete: 'CASCADE', onUpdate: 'CASCADE' },
  )
  @JoinColumn({ name: 'report_id', referencedColumnName: 'id' })
  report: DailyCashReport;

  @Column({ name: 'cash_transaction_id', type: 'bigint', unsigned: true })
  cashTransactionId: string;

  @Column({ name: 'transaction_direction', type: 'varchar', length: 3 })
  transactionDirection: CashTransactionDirection;

  @Column({ name: 'source_type', type: 'varchar', length: 50 })
  sourceType: string;

  @Column({ name: 'source_id', type: 'bigint', nullable: true })
  sourceId: string | null;

  @Column({ name: 'source_ref', type: 'varchar', length: 100, nullable: true })
  sourceRef: string | null;

  @Column({ name: 'transaction_date', type: 'datetime' })
  transactionDate: Date;

  @Column({
    type: 'decimal',
    precision: 18,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  amount: number;

  @Column({ name: 'currency_code', type: 'char', length: 3, default: 'BIF' })
  currencyCode: string;

  @Column({ type: 'text', nullable: true })
  narration: string | null;

  @Column({ name: 'receiver_name', type: 'varchar', length: 255, nullable: true })
  receiverName: string | null;

  @Column({ name: 'voucher_number', type: 'varchar', length: 50, nullable: true })
  voucherNumber: string | null;

  @Column({
    name: 'payment_mode_name',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  paymentModeName: string | null;
}
