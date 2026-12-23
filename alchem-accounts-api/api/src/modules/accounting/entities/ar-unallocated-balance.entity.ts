import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

export enum BalanceType {
  ADVANCE = 'ADVANCE',
  ON_ACCOUNT = 'ON_ACCOUNT',
}

@Entity('ar_unallocated_balance')
export class ARUnallocatedBalance {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  client_id: number;

  @Column()
  company_key: string;

  @Column({ nullable: true })
  source_receipt_id?: number;

  @Column({ type: 'decimal', precision: 19, scale: 4 })
  amount: number;

  @Column()
  balance_type: BalanceType;
}