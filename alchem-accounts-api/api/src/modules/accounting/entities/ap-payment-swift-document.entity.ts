import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('ap_payment_swift_document')
@Index('uq_swift_version', ['payment_id', 'version_no'], { unique: true })
@Index('idx_swift_current', ['payment_id', 'is_current'])
export class ApPaymentSwiftDocument {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'int' }) payment_id!: number;
  @Column({ type: 'int' }) source_payment_waiting_id!: number;
  @Column({ type: 'int' }) version_no!: number;
  @Column({ type: 'varchar', length: 500 }) storage_path!: string;
  @Column({ type: 'varchar', length: 255, nullable: true }) original_name?: string | null;
  @Column({ type: 'varchar', length: 100, nullable: true }) mime_type?: string | null;
  @Column({ type: 'bigint', nullable: true }) file_size?: string | null;
  @Column({ type: 'char', length: 64, nullable: true }) sha256?: string | null;
  @Column({ type: 'tinyint', default: 1 }) is_current!: number;
  @Column({ type: 'int' }) uploaded_by!: number;
  @Column({ type: 'datetime', precision: 6, default: () => 'CURRENT_TIMESTAMP(6)' }) uploaded_at!: Date;
  @Column({ type: 'int', nullable: true }) replaced_by?: number | null;
  @Column({ type: 'datetime', precision: 6, nullable: true }) replaced_at?: Date | null;
  @Column({ type: 'varchar', length: 500, nullable: true }) replace_reason?: string | null;
}