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
import { FiscalPeriod } from '../fiscal-period/entities/fiscal-period.entity';

@Entity('bank_ledger_mapping')
export class BankLedgerMapping {
  @PrimaryGeneratedColumn({
    type: 'bigint',
  })
  id: number;

  @Column({
    name: 'bank_id',
  })
  bankId: number;

  @Column({
    name: 'ledger_account_id',
  })
  ledgerAccountId: number;

  @ManyToOne(() => ChartOfAccount)
  @JoinColumn({
    name: 'ledger_account_id',
  })
  ledgerAccount: ChartOfAccount;

  @Column({
    name: 'fiscal_period_id',
    nullable: true,
  })
  fiscalPeriodId?: number;

  @ManyToOne(() => FiscalPeriod, {
    nullable: true,
  })
  @JoinColumn({
    name: 'fiscal_period_id',
  })
  fiscalPeriod?: FiscalPeriod;

  @Column({
    name: 'is_default',
    default: true,
  })
  isDefault: boolean;

  @CreateDateColumn({
    name: 'created_at',
  })
  createdAt: Date;

  @UpdateDateColumn({
    name: 'updated_at',
  })
  updatedAt: Date;
}