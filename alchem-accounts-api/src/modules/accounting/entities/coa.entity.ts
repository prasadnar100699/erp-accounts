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

  @Column({ type: 'varchar', length: 500, nullable: true })
  description: string | null;

  @Column({ length: 50 })
  account_type: string;

  @Column({ type: 'varchar', length: 10, nullable: true })
  normal_balance: string | null;

  @Column({ default: false })
  allow_posting: boolean;

  @Column({ default: false })
  is_group: boolean;

  @Column({ default: false })
  is_locked: boolean;

  @Column({ default: false })
  system_account: boolean;

  @Column({ default: true })
  is_active: boolean;

  @Column({ type: 'varchar', length: 10, nullable: true })
  currency!: string | null;

  @Column({ nullable: true, type: 'int' })
  parent_id!: number | null;
  
  @Column({ default: false })
  is_default_control: boolean;

  @CreateDateColumn()
  created_at: Date;

  @UpdateDateColumn()
  updated_at: Date;

  // Relations
  @ManyToOne(() => ChartOfAccount, (account) => account.children, { nullable: true })
  @JoinColumn({ name: 'parent_id' })
  parent: ChartOfAccount | null;

  @OneToMany(() => ChartOfAccount, (account) => account.parent)
  children: ChartOfAccount[];
}