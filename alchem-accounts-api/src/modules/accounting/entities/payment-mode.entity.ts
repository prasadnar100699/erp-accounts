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