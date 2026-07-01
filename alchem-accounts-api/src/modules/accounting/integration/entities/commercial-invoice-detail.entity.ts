// src/modules/accounting/integration/purchase/entities/commercial-invoice-detail.entity.ts
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
} from 'typeorm';

@Entity('commercial_invoice_details')
export class CommercialInvoiceDetail {

  @PrimaryGeneratedColumn()
  comm_inv_details_key: number;

  @Column()
  commercial_invoice_key: number;

  @Column()
  product_key: number;

  @Column()
  inv_qty: number;

  @Column('decimal', { precision: 19, scale: 4 })
  unit_price: number;

  @Column('decimal', { precision: 19, scale: 4 })
  amount: number;

  @Column('decimal', { precision: 19, scale: 4 })
  tax_amount: number;

  @Column('decimal', { precision: 19, scale: 4 })
  net_amount: number;

  @Column()
  balance_qty: number;

  @Column({ type: 'date', nullable: true })
  manufacture_date: Date;

  @Column({ type: 'date', nullable: true })
  expiry_date: Date;
}