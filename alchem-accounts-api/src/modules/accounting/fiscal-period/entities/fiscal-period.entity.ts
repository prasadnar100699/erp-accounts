import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
} from 'typeorm';

@Entity('fiscal_periods')
export class FiscalPeriod {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  company_key: number;

  @Column()
  year: number;

  @Column({ type: 'date' })
  start_date: Date;

  @Column({ type: 'date' })
  end_date: Date;

  @Column({ length: 100 })
  period_name: string;

  @Column({
    length: 20,
    default: 'OPEN',
  })
  status: string;

  @Column({
    type: 'boolean',
    default: false,
  })
  locked: boolean;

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