ALTER TABLE party_opening_balance_history
  MODIFY COLUMN operation_status
    ENUM('POSTED', 'UNPOSTED', 'REVERSED', 'CANCELLED')
    NOT NULL DEFAULT 'POSTED';
