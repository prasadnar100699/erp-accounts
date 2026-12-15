import { CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, Column } from 'typeorm';

/** Current approver assignments. User records remain owned by alchem_user_service. */
@Entity({ name: 'approval_module_approvers' })
@Index('uq_approval_approver_company_module_user', ['companyKey', 'moduleCode', 'userKey'], { unique: true })
export class ApprovalModuleApprover {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true }) id: string;
  @Column({ name: 'company_key', type: 'int' }) companyKey: number;
  @Column({ name: 'module_code', type: 'varchar', length: 60 }) moduleCode: string;
  @Column({ name: 'user_key', type: 'int' }) userKey: number;
  @Column({ name: 'assigned_by', type: 'int', nullable: true }) assignedBy: number | null;
  @CreateDateColumn({ name: 'created_at', type: 'timestamp' }) createdAt: Date;
}
