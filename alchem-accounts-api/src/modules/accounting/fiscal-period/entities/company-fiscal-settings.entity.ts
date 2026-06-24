import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
} from 'typeorm';

@Entity('company_fiscal_settings')
export class CompanyFiscalSettings {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({
    unique: true,
  })
  company_key: number;

  @Column({
    nullable: true,
  })
  current_fiscal_period_id?: number;

  @Column({
    default: 1,
  })
  fiscal_year_start_month: number;

  @Column({
    default: 12,
  })
  fiscal_year_end_month: number;

  @Column({
    type: 'datetime',
  })
  created_at: Date;

  @Column({
    nullable: true,
  })
  created_by?: number;

  @Column({
    type: 'datetime',
    nullable: true,
  })
  updated_at?: Date;

  @Column({
    nullable: true,
  })
  updated_by?: number;
}