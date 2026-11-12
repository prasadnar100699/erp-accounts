import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCashTransactionDirection20261112173000 implements MigrationInterface {
  name = 'AddCashTransactionDirection20261112173000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE sti_expense_details
         SET paid_at = created_at
       WHERE paid_at IS NULL
    `);
    await queryRunner.query(`
      ALTER TABLE sti_expense_details
        MODIFY paid_at DATETIME NULL DEFAULT CURRENT_TIMESTAMP
    `);
    await queryRunner.query(`
      ALTER TABLE cash_transactions
        ADD COLUMN direction ENUM('IN', 'OUT') NOT NULL DEFAULT 'OUT' AFTER source_type,
        ADD INDEX idx_cash_dir_date (direction, payment_date)
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE cash_transactions
        DROP INDEX idx_cash_dir_date,
        DROP COLUMN direction
    `);
    await queryRunner.query(`
      ALTER TABLE sti_expense_details
        MODIFY paid_at DATETIME NULL
    `);
  }
}
