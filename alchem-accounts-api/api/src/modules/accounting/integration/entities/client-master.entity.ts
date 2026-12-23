// src/modules/accounting/integration/entities/client-master.entity.ts
import { Entity, PrimaryGeneratedColumn, Column } from 'typeorm';

@Entity({ name: 'client_master' })
export class ClientMaster {
  @PrimaryGeneratedColumn({ type: 'bigint', name: 'client_id' })
  clientId: number;

  @Column({ type: 'smallint', name: 'active_status', nullable: true })
  activeStatus: number | null;

  @Column({ type: 'varchar', length: 255, name: 'client_name', nullable: true })
  clientName: string | null;

  @Column({ type: 'bigint', name: 'company_key' })
  companyKey: number;

  @Column({ type: 'varchar', length: 255, name: 'credit_limit', nullable: true })
  creditLimit: string | null;

  @Column({ type: 'varchar', length: 255, name: 'credit_period', nullable: true })
  creditPeriod: string | null;

  @Column({ type: 'date', name: 'created_date', nullable: true })
  createdDate: Date | null;
}