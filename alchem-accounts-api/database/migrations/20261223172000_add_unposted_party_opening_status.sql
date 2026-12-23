ALTER TABLE party_opening_balance_history
  MODIFY COLUMN operation_status
    ENUM('POSTED', 'UNPOSTED', 'REVERSED', 'CANCELLED')
    NOT NULL DEFAULT 'POSTED';

UPDATE party_opening_balance_history
   SET operation_status = 'UNPOSTED'
 WHERE operation_status = '' AND journal_entry_id IS NULL;
