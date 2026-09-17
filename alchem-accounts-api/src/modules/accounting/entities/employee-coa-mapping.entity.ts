// src/modules/accounting/entities/employee-coa-mapping.entity.ts
import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, Index } from 'typeorm';

@Entity('employee_coa_mapping')
@Index(['employeeKey'], { unique: true })
export class EmployeeCoaMapping {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'employee_key' })
  employeeKey: number;

  @Column({ name: 'coa_account_id' })
  coaAccountId: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}