import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

export type DeletionSagaStatus = 'STARTED' | 'ACCOUNTS_DONE' | 'PURCHASE_DONE' | 'COMPLETED' | 'FAILED';

@Entity('ap_deletion_saga')
@Index('uq_saga_key', ['idempotency_key'], { unique: true })
@Index('uq_saga_payment', ['payment_id'], { unique: true })
export class ApDeletionSaga {
  @PrimaryGeneratedColumn({ type: 'bigint' }) id!: string;
  @Column({ type: 'varchar', length: 100 }) idempotency_key!: string;
  @Column({ type: 'int' }) payment_id!: number;
  @Column({ type: 'int' }) source_payment_waiting_id!: number;
  @Column({ type: 'varchar', length: 30, default: 'STARTED' }) status!: DeletionSagaStatus;
  @Column({ type: 'int', default: 0 }) attempt_count!: number;
  @Column({ type: 'text', nullable: true }) last_error?: string | null;
  @Column({ type: 'varchar', length: 500, nullable: true }) reason?: string | null;
  @Column({ type: 'int' }) requested_by!: number;
  @CreateDateColumn({ type: 'datetime', precision: 6 }) created_at!: Date;
  @UpdateDateColumn({ type: 'datetime', precision: 6 }) updated_at!: Date;
  @Column({ type: 'datetime', precision: 6, nullable: true }) completed_at?: Date | null;
}