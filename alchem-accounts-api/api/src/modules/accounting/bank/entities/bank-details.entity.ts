// src/modules/accounting/bank/entities/bank-details.entity.ts
import { Entity, PrimaryGeneratedColumn, Column } from 'typeorm';

@Entity('bank_details')
export class BankDetails {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  bank_details_key: number;

  @Column({ type: 'bigint' })
  module_key: number;

  @Column({ length: 255 })
  module_name: string;

  @Column({ type: 'bigint' })
  bank_key: number;

  @Column({ length: 255, nullable: true })
  bank_branch_name?: string;

  @Column({ length: 255, nullable: true })
  bank_address?: string;

  @Column({ length: 255, nullable: true })
  account_holder_name?: string;

  /** NEW */
  @Column({ length: 255, nullable: true })
  email?: string;

  /** NEW */
  @Column({ length: 50, nullable: true })
  contact?: string;

  @Column({ length: 255, nullable: true })
  account_number?: string;

  @Column({ length: 255, nullable: true })
  ifsc_code?: string;

  @Column({ length: 255, nullable: true })
  swift_code?: string;

  @Column({ length: 255, nullable: true })
  iban_code?: string;

  @Column({ length: 255 })
  bank_currency: string;

  @Column({ type: 'bit', width: 1, nullable: true, default: () => "b'0'" })
  is_primary?: boolean;

  @Column({ type: 'bigint' })
  company_key: number;

  @Column({ type: 'bit', width: 1, nullable: true, default: () => "b'1'" })
  active_status?: boolean;

  @Column({ type: 'bit', width: 1, nullable: true, default: () => "b'0'" })
  is_verified_and_approved?: boolean;

  @Column({ type: 'bit', width: 1, nullable: true })
  include_in_invoice?: boolean;
}