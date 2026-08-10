// src/modules/accounting/integration/entities/client-contact-details.entity.ts

import { Entity, PrimaryGeneratedColumn, Column } from 'typeorm';

@Entity({ name: 'client_contact_details' })
export class ClientContactDetails {
  @PrimaryGeneratedColumn({ type: 'bigint', name: 'contact_id' })
  contactId: number;

  @Column({ type: 'varchar', length: 255, name: 'contact_name', nullable: true })
  contactName: string | null;

  @Column({ type: 'bigint', name: 'client_id', nullable: true })
  clientId: number | null;

  // Optional columns – keep only if you need them later
  @Column({ type: 'varchar', length: 255, name: 'contact_no', nullable: true })
  contactNo: string | null;

  @Column({ type: 'varchar', length: 255, name: 'email_id', nullable: true })
  emailId: string | null;
}