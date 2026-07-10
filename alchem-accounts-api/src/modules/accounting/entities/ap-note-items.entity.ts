import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
} from 'typeorm';

@Entity('ap_note_items')
@Index('idx_ap_note_items_note', ['note_id'])
@Index('idx_ap_note_items_product', ['item_id'])
@Index('idx_ap_note_items_company', ['company_key'])
export class ApNoteItems {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Column({ type: 'bigint', nullable: false })
  note_id: number;

  @Column({ type: 'int', nullable: false })
  company_key: number;

  @Column({ type: 'bigint', nullable: false })
  item_id: number;

  @Column({ type: 'decimal', precision: 18, scale: 4, nullable: false })
  quantity: string;

  @Column({ type: 'decimal', precision: 18, scale: 2, nullable: false })
  rate: string;

  @Column({ type: 'decimal', precision: 18, scale: 2, nullable: false })
  amount: string;

  @Column({ type: 'bigint', nullable: true })
  invoice_item_id: number | null;

  @CreateDateColumn({ type: 'datetime', default: () => 'CURRENT_TIMESTAMP' })
  created_at: Date;
}