// src/modules/accounting/fx/entities/forex-rate-master.entity.ts
import { Entity, PrimaryGeneratedColumn, Column } from 'typeorm';

@Entity({ name: 'forex_rate_master', database: process.env.INVENTORY_DB_NAME })
export class ForexRateMaster {
  @PrimaryGeneratedColumn({ name: 'forex_rate_key', type: 'bigint' })
  forex_rate_key: number;

  @Column({ type: 'smallint', nullable: true })
  active_status: number | null;

  @Column({ type: 'bigint' })
  company_key: number;

  @Column({ type: 'bigint', nullable: true })
  currency_key: number | null;

  @Column({ type: 'decimal', precision: 19, scale: 4, nullable: true })
  forex_rate_avg: number | null;

  @Column({ type: 'decimal', precision: 19, scale: 4, nullable: true })
  forex_rate_byr: number | null;

  @Column({ type: 'decimal', precision: 19, scale: 4, nullable: true })
  forex_rate_slr: number | null;

  @Column({ type: 'datetime', nullable: true })
  forex_rate_date: Date | null;

  @Column({ type: 'smallint', nullable: true })
  is_delete: number | null;

  @Column({ type: 'decimal', precision: 19, scale: 4, nullable: true })
  market_rate: number | null;
}