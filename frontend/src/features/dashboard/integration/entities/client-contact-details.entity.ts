// src/modules/accounting/integration/entities/client-contact-details.entity.ts
//
// NOTE: Inferred schema -- the spec only specifies the join key
// (contact_person_id) and that a "contact person" display name must be
// resolvable from this table. Verify against the actual
// `client_contact_details` table and adjust as needed.

import { Entity, PrimaryGeneratedColumn, Column } from 'typeorm';

@Entity({ name: 'client_contact_details' })
export class ClientContactDetails {
  @PrimaryGeneratedColumn({ type: 'bigint', name: 'contact_person_id' })
  contactPersonId: number;

  @Column({ type: 'bigint', name: 'client_id', nullable: true })
  clientId: number | null;

  @Column({ type: 'varchar', length: 255, name: 'contact_person', nullable: true })
  contactPerson: string | null;

  @Column({ type: 'varchar', length: 50, name: 'phone', nullable: true })
  phone: string | null;

  @Column({ type: 'varchar', length: 255, name: 'email', nullable: true })
  email: string | null;

  @Column({ type: 'smallint', name: 'active_status', nullable: true })
  activeStatus: number | null;
}
