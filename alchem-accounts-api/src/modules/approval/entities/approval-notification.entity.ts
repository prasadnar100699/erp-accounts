// alchem-accounts-api/src/modules/approval/entities/approval-notification.entity.ts
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity({ name: 'approval_notifications' })
@Index('idx_approval_notifications_recipient', [
  'companyKey',
  'recipientUserKey',
  'readAt',
  'createdAt',
])
@Index('idx_approval_notifications_request', ['requestId'])
export class ApprovalNotification {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({ name: 'company_key', type: 'int', unsigned: true })
  companyKey: number;

  @Column({ name: 'recipient_user_key', type: 'int', unsigned: true })
  recipientUserKey: number;

  @Column({ name: 'request_id', type: 'bigint', unsigned: true })
  requestId: string;

  @Column({ name: 'notification_type', type: 'varchar', length: 50 })
  notificationType: string;

  @Column({ type: 'varchar', length: 255 })
  title: string;

  @Column({ type: 'text' })
  message: string;

  @Column({
    name: 'read_at',
    type: 'datetime',
    nullable: true,
    default: null,
  })
  readAt: Date | null;

  @CreateDateColumn({
    name: 'created_at',
    type: 'datetime',
    precision: 6,
    default: () => 'CURRENT_TIMESTAMP(6)',
  })
  createdAt: Date;
}