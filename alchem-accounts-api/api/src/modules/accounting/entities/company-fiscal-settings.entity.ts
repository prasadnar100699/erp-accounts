import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { FiscalPeriod } from './fiscal-period.entity';

@Entity('company_fiscal_settings')
export class CompanyFiscalSettings {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ unique: true })
  company_key: number;

  @Column({ nullable: true })
  current_fiscal_period_id: number;

  @Column({ default: 1 })
  fiscal_year_start_month: number;

  @Column({ default: 12 })
  fiscal_year_end_month: number;

  @CreateDateColumn()
  created_at: Date;

  @Column({ nullable: true })
  created_by: number;

  @UpdateDateColumn({ nullable: true })
  updated_at: Date;

  @Column({ nullable: true })
  updated_by: number;

  // Relation to current fiscal period
  @ManyToOne(() => FiscalPeriod, { nullable: true })
  @JoinColumn({ name: 'current_fiscal_period_id' })
  currentFiscalPeriod: FiscalPeriod | null;
}