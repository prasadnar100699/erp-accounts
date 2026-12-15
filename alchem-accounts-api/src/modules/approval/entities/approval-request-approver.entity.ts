import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/** Snapshot of approvers when a request is submitted; reassignment won't rewrite history. */
@Entity({ name: 'approval_request_approvers' })
@Index('uq_approval_request_approver', ['requestId', 'userKey'], { unique: true })
export class ApprovalRequestApprover {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true }) id: string;
  @Column({ name: 'request_id', type: 'bigint', unsigned: true }) requestId: string;
  @Column({ name: 'user_key', type: 'int' }) userKey: number;
  @CreateDateColumn({ name: 'created_at', type: 'timestamp' }) createdAt: Date;
}
