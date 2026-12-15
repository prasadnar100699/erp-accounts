import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'approval_requests' })
@Index('idx_approval_request_company_module_status', ['companyKey', 'moduleCode', 'status'])
@Index('idx_approval_request_entity', ['companyKey', 'moduleCode', 'entityType', 'entityId'])
export class ApprovalRequest {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true }) id: string;
  @Column({ name: 'company_key', type: 'int' }) companyKey: number;
  @Column({ name: 'module_code', type: 'varchar', length: 60 }) moduleCode: string;
  @Column({ name: 'operation_code', type: 'varchar', length: 40 }) operationCode: string;
  @Column({ name: 'entity_type', type: 'varchar', length: 100 }) entityType: string;
  @Column({ name: 'entity_id', type: 'varchar', length: 100, nullable: true }) entityId: string | null;
  @Column({ type: 'json' }) payload: Record<string, any>;
  @Column({ name: 'requested_by', type: 'int' }) requestedBy: number;
  @Column({ type: 'enum', enum: ['PENDING', 'PROCESSING', 'APPROVED', 'REJECTED', 'CANCELLED'], default: 'PENDING' }) status: string;
  @Column({ name: 'reviewed_by', type: 'int', nullable: true }) reviewedBy: number | null;
  @Column({ name: 'reviewed_at', type: 'datetime', nullable: true }) reviewedAt: Date | null;
  @Column({ type: 'varchar', length: 1000, nullable: true }) remarks: string | null;
  @CreateDateColumn({ name: 'created_at', type: 'timestamp' }) createdAt: Date;
}
