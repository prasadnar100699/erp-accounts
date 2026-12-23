// entities/bank-slip-template-assignment.entity.ts
import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, ManyToOne, JoinColumn, Unique } from 'typeorm';
import { BankSlipTemplate } from '../bank-slip/entities/bank-slip-template.entity';

@Entity('bank_slip_template_assignments')
@Unique(['template_id', 'bank_id'])
export class BankSlipTemplateAssignment {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  template_id: number;

  @Column()
  bank_id: number;

  @ManyToOne(() => BankSlipTemplate)
  @JoinColumn({ name: 'template_id' })
  template: BankSlipTemplate;

  @CreateDateColumn()
  created_at: Date;
}