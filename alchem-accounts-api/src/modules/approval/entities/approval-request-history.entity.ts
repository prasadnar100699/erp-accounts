import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'approval_request_history' })
@Index('idx_approval_history_request', ['requestId', 'createdAt'])
export class ApprovalRequestHistory {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true }) id: string;
  @Column({ name: 'request_id', type: 'bigint', unsigned: true }) requestId: string;
  @Column({ name: 'action_code', type: 'varchar', length: 40 }) actionCode: string;
  @Column({ name: 'actor_user_key', type: 'int', nullable: true }) actorUserKey: number | null;
  @Column({ type: 'varchar', length: 1000, nullable: true }) remarks: string | null;
  @CreateDateColumn({ name: 'created_at', type: 'timestamp' }) createdAt: Date;
}
