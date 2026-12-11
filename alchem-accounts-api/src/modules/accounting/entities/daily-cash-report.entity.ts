
import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';

import { CashHandover } from './cash-handover.entity';
import { DailyCashReportLine } from './daily-cash-report-line.entity';

const decimalTransformer = {
  to: (value: number) => value,
  from: (value: string | null) =>
    value == null ? 0 : Number(value),
};

export type DailyCashReportStatus = 'GENERATED' | 'CANCELLED';

@Entity('daily_cash_reports')
@Unique('uq_daily_cash_report_no', ['reportNo'])
@Unique('uq_daily_cash_report_handover', ['handoverId'])
@Index('idx_daily_cash_report_company_date', ['companyKey', 'reportDate'])
@Index('idx_daily_cash_report_cashier_date', ['cashierKey', 'reportDate'])
export class DailyCashReport {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id: string;

  @Column({ name: 'report_no', type: 'varchar', length: 40 })
  reportNo: string;

  @Column({ name: 'handover_id', type: 'bigint', unsigned: true })
  handoverId: string;

  @ManyToOne(() => CashHandover, { onDelete: 'RESTRICT', onUpdate: 'CASCADE' })
  @JoinColumn({ name: 'handover_id', referencedColumnName: 'id' })
  handover: CashHandover;

  @Column({ name: 'company_key', type: 'int' })
  companyKey: number;

  @Column({ name: 'report_date', type: 'date' })
  reportDate: string;

  @Column({ name: 'cashier_key', type: 'int' })
  cashierKey: number;

  @Column({ name: 'cashier_name', type: 'varchar', length: 150 })
  cashierName: string;

  @Column({ name: 'handed_over_to_key', type: 'int', nullable: true })
  handedOverToKey: number | null;

  @Column({ name: 'handed_over_to_name', type: 'varchar', length: 150 })
  handedOverToName: string;

  @Column({
    name: 'opening_cash',
    type: 'decimal',
    precision: 18,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  openingCash: number;

  @Column({
    name: 'cash_received',
    type: 'decimal',
    precision: 18,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  cashReceived: number;

  @Column({
    name: 'cash_paid',
    type: 'decimal',
    precision: 18,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  cashPaid: number;

  @Column({
    name: 'today_cash',
    type: 'decimal',
    precision: 18,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  todayCash: number;

  @Column({
    name: 'total_before',
    type: 'decimal',
    precision: 18,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  totalBefore: number;

  @Column({
    name: 'actual_cash',
    type: 'decimal',
    precision: 18,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  actualCash: number;

  @Column({
    name: 'handover_amount',
    type: 'decimal',
    precision: 18,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  handoverAmount: number;

  @Column({
    name: 'cash_difference',
    type: 'decimal',
    precision: 18,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  cashDifference: number;

  @Column({ name: 'currency_code', type: 'char', length: 3, default: 'BIF' })
  currencyCode: string;

  @Column({
    type: 'varchar',
    length: 12,
    default: 'GENERATED',
  })
  status: DailyCashReportStatus;

  @Column({ type: 'varchar', length: 500, nullable: true })
  remarks: string | null;

  @Column({ name: 'generated_by', type: 'int' })
  generatedBy: number;

  @Column({
    name: 'generated_at',
    type: 'datetime',
    precision: 0,
  })
  generatedAt: Date;

  @Column({ name: 'cancelled_at', type: 'datetime', nullable: true })
  cancelledAt: Date | null;

  @OneToMany(
    () => DailyCashReportLine,
    (line) => line.report,
    { cascade: false },
  )
  lines: DailyCashReportLine[];
}
