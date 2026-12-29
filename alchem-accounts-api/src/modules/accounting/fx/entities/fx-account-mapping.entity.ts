// src/modules/accounting/fx/entities/fx-account-mapping.entity.ts
import { Entity, PrimaryGeneratedColumn, Column, Index } from 'typeorm';

@Entity('fx_account_mapping')
@Index(['company_key', 'module'], { unique: true })
export class FxAccountMapping {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  company_key: number;

  // 'AP' | 'AR'
  @Column({ type: 'varchar', length: 10 })
  module: string;

  @Column({ type: 'int' })
  gain_account_id: number;

  @Column({ type: 'int' })
  loss_account_id: number;
}
