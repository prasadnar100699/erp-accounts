import { Entity, PrimaryGeneratedColumn, Column } from 'typeorm';

@Entity('company_bank_details')
export class CompanyBankDetails {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  company_bank_details_key: number;

  @Column({ type: 'bigint', nullable: true })
  bank_key: number;

  @Column({ length: 200, nullable: true })
  bank_name?: string;

  @Column({ length: 200, nullable: true })
  account_no?: string;

  @Column({ length: 100, nullable: true })
  swift_code?: string;

  @Column({ length: 20, nullable: true })
  bank_currency?: string;

  @Column({ default: false })
  delete_flag: boolean;

  @Column({ default: true })
  active_status: boolean;
}
