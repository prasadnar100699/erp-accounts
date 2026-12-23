import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
} from 'typeorm';

@Entity('exchange_rates')
@Index('unique_currency_date', ['currency_code', 'rate_date'], {
  unique: true,
})
@Index('idx_currency_date', ['currency_code', 'rate_date'])
export class ExchangeRate {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({
    type: 'varchar',
    length: 10,
  })
  currency_code: string;

  @Column({
    type: 'decimal',
    precision: 18,
    scale: 6,
  })
  rate: string;

  @Column({
    type: 'date',
  })
  rate_date: Date;

  @Column({
    type: 'varchar',
    length: 50,
    nullable: true,
  })
  source: string | null;

  @CreateDateColumn({
    type: 'datetime',
  })
  created_at: Date;
}