import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
} from 'typeorm';

@Entity('bank_slip_templates')
export class BankSlipTemplate {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({
    type: 'int',
    nullable: true,
  })
  bank_id: number | null;

  @Column({
    type: 'varchar',
    length: 200,
    unique: true,
  })
  slip_module: string;

  @Column({
    type: 'int',
    unique: true,
  })
  template_no: number;

  @Column({
    type: 'varchar',
    length: 36,
    unique: true,
  })
  template_uid: string;

  @CreateDateColumn({
    type: 'timestamp',
  })
  created_at: Date;
}