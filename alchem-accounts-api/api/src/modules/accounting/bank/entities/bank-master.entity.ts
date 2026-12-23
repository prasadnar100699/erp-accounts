import { Entity, PrimaryGeneratedColumn, Column } from 'typeorm';

/**
 * bank_master — lives in the USERS DB (alchem_user_service)
 *
 * mysql> desc alchem_user_service.bank_master;
 * bank_key          int           PRI auto_increment
 * bank_name         varchar(100)  NO
 * active_status     bit(1)        YES
 * delete_flag       bit(1)        NO
 * date_of_creation  date          YES
 */
@Entity('bank_master')
export class BankMaster {
  @PrimaryGeneratedColumn({ type: 'int' })
  bank_key: number;

  @Column({ length: 100 })
  bank_name: string;

  @Column({ type: 'bit', width: 1, nullable: true })
  active_status: boolean | null;

  @Column({ type: 'bit', width: 1, default: false })
  delete_flag: boolean;

  @Column({ type: 'date', nullable: true })
  date_of_creation: Date | null;
}
