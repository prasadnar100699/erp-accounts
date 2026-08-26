// entities/bank-slip-template.entity.ts
import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';

@Entity('bank_slip_templates')
export class BankSlipTemplate {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int', nullable: true })
  bank_id: number | null;

  // Maps directly to a factory key, e.g. 'BCB', 'CRDB' — NOT a python module path anymore
  @Column({ name: 'slip_module', type: 'varchar', length: 50, unique: true, nullable: true })
  slip_module: string;

  @Column({ type: 'int', unique: true })
  template_no: number;

  @Column({ type: 'varchar', length: 36, unique: true })
  template_uid: string;

  @CreateDateColumn()
  created_at: Date;
}