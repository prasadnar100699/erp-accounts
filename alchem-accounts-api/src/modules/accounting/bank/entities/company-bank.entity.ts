import { Entity, PrimaryGeneratedColumn, Column } from 'typeorm';

@Entity('company_bank_details')
export class CompanyBankDetails {

  @PrimaryGeneratedColumn()
  company_bank_details_key: number;

  @Column()
  bank_key: number;

  @Column()
  bank_name: string;

  @Column()
  bank_br_name: string;

  @Column()
  account_no: string;

  @Column({ nullable: true })
  address?: string;

  @Column({ nullable: true })
  ifsc?: string;

  @Column({ nullable: true })
  swift_code?: string;

  @Column({ nullable: true })
  ad_code?: string;

  @Column({ nullable: true })
  bsr_code?: string;

  @Column({ nullable: true })
  company_key?: number;

  @Column({ nullable: true })
  user_key?: number;

  @Column({ nullable: true })
  iban_code?: string;

  @Column({ nullable: true })
  account_holder_name?: string;

  @Column({ nullable: true })
  currency_key?: number;
}