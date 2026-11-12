// entities/ap-payment-audit.entity.ts
import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('ap_payment_audit')
export class ApPaymentAudit {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: number;

  @Column({ type: 'bigint' })
  payment_id!: number;

  @Column({ length: 80 })
  action!: string;

  @Column({ length: 50, nullable: true })
  old_status?: string;

  @Column({ length: 50, nullable: true })
  new_status?: string;

  // ── FX snapshot at the moment this audit event happened ──
  @Column({ type: 'varchar', length: 10, nullable: true })
  invoice_currency?: string | null;

  @Column({ type: 'decimal', precision: 19, scale: 4, nullable: true })
  foreign_amount?: number | null;

  @Column({ type: 'decimal', precision: 18, scale: 6, nullable: true })
  fx_rate?: number | null;

  @Column({ type: 'varchar', length: 10, nullable: true })
  local_currency?: string | null;

  @Column({ type: 'decimal', precision: 19, scale: 4, nullable: true })
  local_amount?: number | null;

    @Column({ type: 'int', nullable: true })
  source_waiting_id?: number | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  old_value?: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  new_value?: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  reason?: string | null;

  @Column({ type: 'text', nullable: true })
  remarks?: string | null;

  @Column()
  performed_by!: number;

  @CreateDateColumn({ type: 'datetime', name: 'performed_at' })
  performed_at!: Date;
}