UPDATE chart_of_accounts
SET currency = 'BIF'
WHERE currency IS NULL OR currency = '';

ALTER TABLE chart_of_accounts
MODIFY currency VARCHAR(10) NOT NULL DEFAULT 'BIF';
