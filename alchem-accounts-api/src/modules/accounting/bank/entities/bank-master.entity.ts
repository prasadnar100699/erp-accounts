import { Entity, PrimaryGeneratedColumn, Column } from 'typeorm';

@Entity('bank_master')
export class BankMaster {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  bank_key: number;

  @Column({ length: 200 })
  bank_name: string;

  @Column({ default: false })
  delete_flag: boolean;

  @Column({ default: true })
  active_status: boolean;
}
