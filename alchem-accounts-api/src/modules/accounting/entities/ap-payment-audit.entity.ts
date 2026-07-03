import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('ap_payment_audit')
export class ApPaymentAudit {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: number;

  @Column({ type: 'bigint' })
  payment_id!: number;

  @Column({ length: 80 })
  action!: string;

  @Column({
    length: 50,
    nullable: true,
  })
  old_status?: string;

  @Column({
    length: 50,
    nullable: true,
  })
  new_status?: string;

  @Column()
  performed_by!: number;

  @CreateDateColumn({
    type: 'datetime',
    name: 'performed_at',
  })
  performed_at!: Date;
}