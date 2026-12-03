import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

import { ChartOfAccount } from '../entities/coa.entity';

@Entity('payment_mode')
export class PaymentMode {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({
    type: 'varchar',
    length: 100,
    unique: true,
  })
  name: string;

  @Column({
    type: 'varchar',
    length: 30,
    nullable: true,
  })
  code?: string;

  @Column({
    type: 'enum',
    enum: ['CASH', 'BANK', 'CHEQUE', 'WALLET'],
    default: 'BANK',
  })
  category: 'CASH' | 'BANK' | 'CHEQUE' | 'WALLET';

  @Column({ name: 'auto_post', type: 'tinyint', default: 1 })
  autoPost: boolean;

  @Column({ name: 'allow_cash_client', type: 'tinyint', default: 1 })
  allowCashClient: boolean;

  @Column({ name: 'allow_credit_client', type: 'tinyint', default: 1 })
  allowCreditClient: boolean;

  @Column({ name: 'show_in_cashier', type: 'tinyint', default: 1 })
  showInCashier: boolean;

  @Column({
    type: 'text',
    nullable: true,
  })
  description?: string;

  @Column({
    name: 'ledger_account_id',
    nullable: true,
  })
  ledgerAccountId?: number;

  @ManyToOne(
    () => ChartOfAccount,
    {
      nullable: true,
      eager: false,
    },
  )
  @JoinColumn({
    name: 'ledger_account_id',
  })
  ledgerAccount?: ChartOfAccount;

  @Column({
    name: 'is_active',
    type: 'boolean',
    default: true,
  })
  isActive: boolean;

  @CreateDateColumn({
    name: 'created_at',
  })
  createdAt: Date;

  @UpdateDateColumn({
    name: 'updated_at',
  })
  updatedAt: Date;

  @Column({
    name: 'created_by',
    nullable: true,
  })
  createdBy?: number;

  @Column({
    name: 'updated_by',
    nullable: true,
  })
  updatedBy?: number;
}