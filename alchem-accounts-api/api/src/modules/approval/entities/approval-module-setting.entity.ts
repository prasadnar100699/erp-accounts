import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/** One row per company + module + operation. No implicit administrator approver. */
@Entity({ name: 'approval_module_settings' })
@Index('uq_approval_setting_company_module_operation', ['companyKey', 'moduleCode', 'operationCode'], { unique: true })
export class ApprovalModuleSetting {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true }) id: string;
  @Column({ name: 'company_key', type: 'int' }) companyKey: number;
  @Column({ name: 'module_code', type: 'varchar', length: 60 }) moduleCode: string;
  @Column({ name: 'operation_code', type: 'varchar', length: 40 }) operationCode: string;
  @Column({ name: 'approval_enabled', type: 'boolean', default: false }) approvalEnabled: boolean;
  @Column({ name: 'created_by', type: 'int', nullable: true }) createdBy: number | null;
  @Column({ name: 'updated_by', type: 'int', nullable: true }) updatedBy: number | null;
  @CreateDateColumn({ name: 'created_at', type: 'timestamp' }) createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamp' }) updatedAt: Date;
}
