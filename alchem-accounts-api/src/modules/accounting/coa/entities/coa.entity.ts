// src/modules/accounting/coa/entities/coa.entity.ts
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
} from 'typeorm';

@Entity('chart_of_accounts')
export class ChartOfAccount {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ unique: true, length: 50 })
  code: string;

  @Column({ length: 255 })
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string;

  @Column({ length: 50 })
  account_type: string;

  @Column({ length: 10, nullable: true })
  normal_balance: string;

  @Column({ default: false })
  allow_posting: boolean;

  @Column({ default: false })
  is_group: boolean;

  @Column({ default: false })
  is_locked: boolean;

  @Column({ default: true })
  system_account: boolean;

  @Column({ default: true })
  is_active: boolean;

  @Column({ length: 10, default: 'INR' })
  currency: string;

  @Column({ nullable: true })
  parent_id: number;

  @Column({ default: false })
  is_default_control: boolean;

  @CreateDateColumn()
  created_at: Date;

  @UpdateDateColumn()
  updated_at: Date;

  // Relations
  @ManyToOne(() => ChartOfAccount, (account) => account.children, { nullable: true })
  @JoinColumn({ name: 'parent_id' })
  parent: ChartOfAccount;

  @OneToMany(() => ChartOfAccount, (account) => account.parent)
  children: ChartOfAccount[];
}