import { MigrationInterface, QueryRunner } from 'typeorm';

export class NormalizeCashTransactionUserFields20261112175000
  implements MigrationInterface
{
  name = 'NormalizeCashTransactionUserFields20261112175000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE cash_transactions
        MODIFY narration TEXT NULL
    `);
    await queryRunner.query(`
      UPDATE cash_transactions
         SET narration = CASE
           WHEN narration IS NULL OR narration = '' THEN remarks
           WHEN remarks IS NULL OR remarks = '' OR remarks = narration THEN narration
           ELSE CONCAT(narration, '\\n', remarks)
         END
       WHERE remarks IS NOT NULL AND remarks <> ''
    `);
    await queryRunner.query(`
      UPDATE cash_transactions
         SET paid_by = NULL
       WHERE paid_by = 0
    `);
    await queryRunner.query(`
      ALTER TABLE cash_transactions
        DROP COLUMN paid_by_name,
        DROP COLUMN remarks,
        DROP COLUMN is_posted,
        DROP COLUMN fiscal_period_id,
        ADD INDEX idx_cash_paid_by (paid_by)
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE cash_transactions
        DROP INDEX idx_cash_paid_by,
        ADD COLUMN paid_by_name VARCHAR(150) NULL,
        ADD COLUMN remarks VARCHAR(1000) NULL,
        ADD COLUMN is_posted TINYINT(1) NOT NULL DEFAULT 0,
        ADD COLUMN fiscal_period_id BIGINT UNSIGNED NULL
    `);
    await queryRunner.query(`
      UPDATE cash_transactions
         SET remarks = LEFT(narration, 1000),
             is_posted = CASE
               WHEN status = 'POSTED' OR journal_entry_id IS NOT NULL THEN 1
               ELSE 0
             END
    `);
  }
}
