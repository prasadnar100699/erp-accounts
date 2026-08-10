// integration/entities/supporting-accounts.entity.ts
import { Entity, PrimaryGeneratedColumn, Column, PrimaryColumn } from 'typeorm';

@Entity('supporting_accounts')
export class SupportingAccounts {
  @PrimaryColumn()
  supporting_accounts_key: number;

  @Column()
  name: string;

  @Column()
  company_key: number;

  @Column({ nullable: true })
  currency_key: number;
}