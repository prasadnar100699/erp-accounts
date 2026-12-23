import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('fiscal_periods')
export class FiscalPeriod {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  company_key: number;

  @Column()
  year: number;

  @Column()
  start_date: Date;

  @Column()
  end_date: Date;

  @Column()
  period_name: string;

  @Column({ default: 'OPEN' })
  status: string;

  @Column({ default: false })
  locked: boolean;

  @CreateDateColumn()
  created_at: Date;

  @Column({ nullable: true })
  created_by: number;

  @UpdateDateColumn({ nullable: true })
  updated_at: Date;

  @Column({ nullable: true })
  updated_by: number;
}