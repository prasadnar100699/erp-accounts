import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
  Unique,
} from 'typeorm';

@Entity('ap_note_adjustments')
@Unique('uq_note_invoice', ['note_id', 'invoice_id'])
@Index('idx_ap_note_adjustments_note', ['note_id'])
@Index('idx_ap_note_adjustments_invoice', ['invoice_id'])
export class ApNoteAdjustments {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Column({ type: 'bigint', nullable: false })
  note_id: number;

  @Column({ type: 'bigint', nullable: false })
  invoice_id: number;

  @Column({ type: 'decimal', precision: 18, scale: 2, nullable: false })
  adjusted_amount: string;

  @CreateDateColumn({ type: 'datetime', default: () => 'CURRENT_TIMESTAMP' })
  created_at: Date;
}