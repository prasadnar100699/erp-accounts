import {
  MigrationInterface,
  QueryRunner,
  Table,
  TableIndex,
} from 'typeorm';

export class CreateApprovalNotifications20261215120000
  implements MigrationInterface
{
  name = 'CreateApprovalNotifications20261215120000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const exists = await queryRunner.hasTable('approval_notifications');
    if (exists) {
      return;
    }

    await queryRunner.createTable(
      new Table({
        name: 'approval_notifications',
        columns: [
          {
            name: 'id',
            type: 'int',
            unsigned: true,
            isPrimary: true,
            isGenerated: true,
            generationStrategy: 'increment',
          },
          {
            name: 'company_key',
            type: 'int',
            unsigned: true,
            isNullable: false,
          },
          {
            name: 'recipient_user_key',
            type: 'int',
            unsigned: true,
            isNullable: false,
          },
          {
            name: 'request_id',
            type: 'int',
            unsigned: true,
            isNullable: false,
          },
          {
            name: 'notification_type',
            type: 'varchar',
            length: '50',
            isNullable: false,
          },
          {
            name: 'title',
            type: 'varchar',
            length: '255',
            isNullable: false,
          },
          {
            name: 'message',
            type: 'text',
            isNullable: false,
          },
          {
            name: 'read_at',
            type: 'datetime',
            isNullable: true,
            default: null,
          },
          {
            name: 'created_at',
            type: 'datetime',
            precision: 6,
            isNullable: false,
            default: 'CURRENT_TIMESTAMP(6)',
          },
        ],
        engine: 'InnoDB',
      }),
      true,
    );

    await queryRunner.createIndex(
      'approval_notifications',
      new TableIndex({
        name: 'idx_approval_notifications_recipient',
        columnNames: [
          'company_key',
          'recipient_user_key',
          'read_at',
          'created_at',
        ],
      }),
    );

    await queryRunner.createIndex(
      'approval_notifications',
      new TableIndex({
        name: 'idx_approval_notifications_request',
        columnNames: ['request_id'],
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('approval_notifications')) {
      await queryRunner.dropTable('approval_notifications');
    }
  }
}
