// src/modules/accounting/fx/entities/fx-daily-rate.entity.ts
import { Entity, PrimaryGeneratedColumn, Column, Index } from 'typeorm';

@Entity('fx_daily_rates')
@Index(['rate_date', 'currency_code'], { unique: true })
export class FxDailyRate {
  @PrimaryGeneratedColumn()
  rate_id: number;

  @Column({ type: 'bigint' })
  company_key: number;

  @Column({ type: 'date' })
  rate_date: string;

  @Column({ type: 'varchar', length: 10 })
  currency_code: string;

  @Column({ type: 'decimal', precision: 18, scale: 6 })
  exchange_rate: number;

  @Column({ type: 'datetime', nullable: true })
  created_at: Date;

  @Column({ type: 'datetime', nullable: true })
  updated_at: Date;
}
