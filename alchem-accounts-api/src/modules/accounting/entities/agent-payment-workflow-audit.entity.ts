
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
} from 'typeorm';

@Entity('agent_payment_workflow_audit')
@Index('idx_agent_payment_workflow_audit_payment', ['payment_id'])
export class AgentPaymentWorkflowAudit {
  @PrimaryGeneratedColumn({
    type: 'bigint',
    unsigned: true,
  })
  id: string;

  @Column({
    type: 'bigint',
    unsigned: true,
  })
  payment_id: string;

  @Column({
    type: 'varchar',
    length: 60,
  })
  action: string;

  @Column({
    type: 'varchar',
    length: 40,
    nullable: true,
  })
  new_status: string | null;

  @Column({
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  reference_no: string | null;

  @Column({
    type: 'date',
    nullable: true,
  })
  sent_date: Date | null;

  @Column({
    type: 'varchar',
    length: 500,
    nullable: true,
  })
  remarks: string | null;

  @Column({
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  document_name: string | null;

  @Column({
    type: 'bigint',
    nullable: true,
  })
  performed_by: string | null;

  @CreateDateColumn({ type: 'timestamp' })
  performed_at: Date;
}
