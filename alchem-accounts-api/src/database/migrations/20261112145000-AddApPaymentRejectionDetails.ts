import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddApPaymentRejectionDetails20261112145000
  implements MigrationInterface
{
  name = 'AddApPaymentRejectionDetails20261112145000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE ap_payment_workflow
        ADD COLUMN rejection_type VARCHAR(30) NULL,
        ADD COLUMN rejection_reason TEXT NULL,
        ADD COLUMN rejected_by INT NULL,
        ADD COLUMN rejected_at DATETIME(6) NULL
    `);
    await queryRunner.query(`
      UPDATE ap_payment_workflow
         SET rejection_type = 'REJECTED_FROM_BANK',
             rejection_reason = bank_rejection_reason,
             rejected_by = bank_rejected_by,
             rejected_at = bank_rejected_at
       WHERE bank_status = 'REJECTED_FROM_BANK'
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE ap_payment_workflow
        DROP COLUMN rejected_at,
        DROP COLUMN rejected_by,
        DROP COLUMN rejection_reason,
        DROP COLUMN rejection_type
    `);
  }
}
