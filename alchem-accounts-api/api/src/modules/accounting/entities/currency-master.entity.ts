import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
} from 'typeorm';

@Entity('currency_master')
export class CurrencyMaster {
  @PrimaryGeneratedColumn()
  currency_key: number;

  @Column({ length: 100 })
  currency_name: string;

  @Column({ length: 10 })
  currency_code: string;

  @Column({ length: 10, nullable: true })
  symbol: string;

  @Column({ nullable: true })
  country_key: number;

  @Column({ default: false })
  delete_flag: boolean;

  @Column({ type: 'bigint', nullable: true })
  decimal_places: number | null;
}