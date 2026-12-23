import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

const decimal = {
  to: (v: number) => v,
  from: (v: string | null) => (v == null ? 0 : Number(v)),
};

export type CashHandoverStatus = 'SUBMITTED' | 'CANCELLED';

@Entity('cash_handovers')
@Unique('uq_cash_handover_no', ['handoverNo'])
@Unique('uq_cash_handover_day', ['companyKey', 'handoverDate', 'activeFlag'])
export class CashHandover {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id: string;

  @Column({ name: 'handover_no', type: 'varchar', length: 40 })
  handoverNo: string;

  @Column({ name: 'company_key', type: 'int' })
  companyKey: number;

  @Column({ name: 'handover_date', type: 'date' })
  handoverDate: string;

  @Column({ name: 'cashier_key', type: 'int' })
  cashierKey: number;

  @Column({ name: 'cashier_name', type: 'varchar', length: 150 })
  cashierName: string;

  @Column({ name: 'handed_over_to_key', type: 'int', nullable: true })
  handedOverToKey: number | null;

  @Column({ name: 'handed_over_to_name', type: 'varchar', length: 150 })
  handedOverToName: string;

  @Column({ name: 'qty_100', type: 'int', unsigned: true, default: 0 })
  qty100: number;

  @Column({ name: 'qty_500', type: 'int', unsigned: true, default: 0 })
  qty500: number;

  @Column({ name: 'qty_1000', type: 'int', unsigned: true, default: 0 })
  qty1000: number;

  @Column({ name: 'qty_2000', type: 'int', unsigned: true, default: 0 })
  qty2000: number;

  @Column({ name: 'qty_5000', type: 'int', unsigned: true, default: 0 })
  qty5000: number;

  @Column({ name: 'qty_10000', type: 'int', unsigned: true, default: 0 })
  qty10000: number;

  @Column({ name: 'currency_code', type: 'char', length: 3, default: 'BIF' })
  currencyCode: string;

  @Column({ name: 'handover_amount', type: 'decimal', precision: 18, scale: 2, transformer: decimal })
  handoverAmount: number;

  @Column({ name: 'opening_cash', type: 'decimal', precision: 18, scale: 2, transformer: decimal })
  openingCash: number;

  @Column({ name: 'today_cash', type: 'decimal', precision: 18, scale: 2, transformer: decimal })
  todayCash: number;

  @Column({ name: 'total_before', type: 'decimal', precision: 18, scale: 2, transformer: decimal })
  totalBefore: number;

  @Column({ name: 'closing_balance', type: 'decimal', precision: 18, scale: 2, transformer: decimal })
  closingBalance: number;

  @Column({ type: 'varchar', length: 500, nullable: true })
  remarks: string | null;

  @Column({ type: 'varchar', length: 12, default: 'SUBMITTED' })
  status: CashHandoverStatus;

  /** 1 while SUBMITTED, NULL once cancelled; backs the one-per-day unique key. */
  @Column({ name: 'active_flag', type: 'tinyint', nullable: true, default: 1 })
  activeFlag: number | null;

  @Column({ name: 'cancelled_by', type: 'int', nullable: true })
  cancelledBy: number | null;

  @Column({ name: 'cancelled_at', type: 'datetime', nullable: true })
  cancelledAt: Date | null;

  @Column({ name: 'cancel_reason', type: 'varchar', length: 300, nullable: true })
  cancelReason: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
