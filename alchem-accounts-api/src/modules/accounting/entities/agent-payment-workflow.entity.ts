import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

@Entity('agent_payment_workflow')
@Index('uq_agent_payment_workflow_payment', ['payment_id'], {
  unique: true,
})
export class AgentPaymentWorkflow {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id: string;

  @Column({ type: 'bigint', unsigned: true })
  payment_id: string;

  @Column({ type: 'varchar', length: 40, default: 'PENDING' })
  bank_status: string;

  @Column({ type: 'tinyint', width: 1, default: 0 })
  ovp_sent: boolean;

  @Column({ type: 'date', nullable: true })
  ovp_sent_date: Date | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  ovp_reference_no: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  ovp_document_path: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  ovp_document_name: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  ovp_remarks: string | null;

  @Column({ type: 'bigint', nullable: true })
  ovp_updated_by: string | null;

  @Column({ type: 'datetime', nullable: true })
  ovp_updated_at: Date | null;

  @CreateDateColumn({ type: 'timestamp' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updated_at: Date;
}
