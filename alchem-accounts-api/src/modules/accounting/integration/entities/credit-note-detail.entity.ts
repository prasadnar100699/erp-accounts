import { Entity, PrimaryGeneratedColumn, Column } from 'typeorm';

@Entity({ name: 'credit_note_details' })
export class CreditNoteDetailEntity {
  @PrimaryGeneratedColumn({ name: 'credit_note_detail_id' })
  creditNoteDetailId: number;

  @Column({ name: 'available_quantity', type: 'bigint', nullable: true })
  availableQuantity: number;

  @Column({ name: 'batch_name', nullable: true })
  batchName: string;

  @Column({ name: 'discount', type: 'decimal', precision: 19, scale: 2, nullable: true })
  discount: string;

  @Column({ name: 'invoice_quantity', type: 'bigint', nullable: true })
  invoiceQuantity: number;

  @Column({ name: 'price_type', nullable: true })
  priceType: string;

  @Column({ name: 'product_id', type: 'bigint', nullable: true })
  productId: number;

  @Column({ name: 'product_rate', type: 'decimal', precision: 19, scale: 2, nullable: true })
  productRate: string;

  @Column({ name: 'quantity', type: 'bigint', nullable: true })
  quantity: number;

  @Column({ name: 'remark', nullable: true })
  remark: string;

  @Column({ name: 'tax_percentage', type: 'decimal', precision: 19, scale: 2, nullable: true })
  taxPercentage: string;

  @Column({ name: 'credit_note_id', type: 'bigint', nullable: true })
  creditNoteId: number;
}