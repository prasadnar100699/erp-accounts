CREATE TABLE IF NOT EXISTS foreign_currency_payment_details (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  transaction_type ENUM('SUPPLIER','AGENT') NOT NULL,
  payment_id BIGINT NOT NULL,
  invoice_id BIGINT NOT NULL,
  party_id BIGINT NOT NULL,
  party_name VARCHAR(255) NULL,
  invoice_number VARCHAR(150) NULL,
  company_key VARCHAR(100) NULL,
  invoice_currency VARCHAR(10) NOT NULL,
  local_currency VARCHAR(10) NOT NULL,
  invoice_date DATE NULL,
  invoice_foreign_amount DECIMAL(20,6) NOT NULL,
  invoice_exchange_rate DECIMAL(20,8) NOT NULL,
  invoice_local_amount DECIMAL(20,2) NOT NULL,
  payment_foreign_amount DECIMAL(20,6) NOT NULL,
  payment_exchange_rate DECIMAL(20,8) NOT NULL,
  payment_local_amount DECIMAL(20,2) NOT NULL,
  carrying_local_amount DECIMAL(20,2) NOT NULL,
  realized_fx_difference DECIMAL(20,2) NOT NULL DEFAULT 0,
  realized_fx_type ENUM('GAIN','LOSS','NONE') NOT NULL DEFAULT 'NONE',
  realized_fx_gain_amount DECIMAL(20,2) NOT NULL DEFAULT 0,
  realized_fx_loss_amount DECIMAL(20,2) NOT NULL DEFAULT 0,
  outstanding_foreign_amount DECIMAL(20,6) NOT NULL DEFAULT 0,
  outstanding_local_book_value DECIMAL(20,2) NOT NULL DEFAULT 0,
  payment_date DATE NOT NULL,
  fiscal_period_id BIGINT NULL,
  bank_reference VARCHAR(255) NULL,
  payment_reference VARCHAR(255) NULL,
  transaction_number VARCHAR(255) NULL,
  proof_path VARCHAR(500) NULL,
  swift_reference VARCHAR(255) NULL,
  bank_name VARCHAR(255) NULL,
  rate_source VARCHAR(50) NULL,
  payment_mode VARCHAR(60) NULL,
  bank_id BIGINT NULL,
  narration TEXT NULL,
  journal_entry_id BIGINT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
  reversal_of_id BIGINT NULL,
  created_by BIGINT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_fx_settlement_transaction (transaction_type, payment_id),
  KEY idx_fx_settlement_invoice (transaction_type, invoice_id),
  KEY idx_fx_settlement_party_date (party_id, payment_date),
  KEY idx_fx_settlement_currency_date (invoice_currency, payment_date),
  KEY idx_fx_settlement_company_date (company_key, payment_date),
  KEY idx_fx_settlement_payment_date (payment_date),
  KEY idx_fx_settlement_invoice_number (invoice_number)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Make payment journal source amounts explicit. FX gain/loss lines are created
-- without a COA account intentionally: an administrator must assign the proper
-- company-specific ledger in Accounting Event Mapping before FX settlement posting.
UPDATE accounting_event_mapping_line ml
JOIN accounting_event e ON e.id = ml.event_id
SET ml.source_field = 'carrying_local_amount', ml.description = 'Debit supplier liability at current carrying value'
WHERE e.event_code = 'SUPPLIER_PAYMENT' AND ml.sequence = 10;

UPDATE accounting_event_mapping_line ml
JOIN accounting_event e ON e.id = ml.event_id
SET ml.source_field = 'payment_local_amount', ml.description = 'Credit actual local-currency bank payment'
WHERE e.event_code = 'SUPPLIER_PAYMENT' AND ml.sequence = 20;

INSERT INTO accounting_event_mapping_line
(event_id, account_id, entry_type, sequence, source_field, is_dynamic, dynamic_source, description, fixed_amount, amount_modifier, is_active, created_at, updated_at)
SELECT e.id, NULL, 'DEBIT', 30, 'realized_fx_loss_amount', 0, NULL, 'Realized foreign exchange loss (assign expense ledger)', NULL, NULL, 1, NOW(), NOW()
FROM accounting_event e
WHERE e.event_code = 'SUPPLIER_PAYMENT'
AND NOT EXISTS (SELECT 1 FROM accounting_event_mapping_line x WHERE x.event_id = e.id AND x.source_field = 'realized_fx_loss_amount');

INSERT INTO accounting_event_mapping_line
(event_id, account_id, entry_type, sequence, source_field, is_dynamic, dynamic_source, description, fixed_amount, amount_modifier, is_active, created_at, updated_at)
SELECT e.id, NULL, 'CREDIT', 40, 'realized_fx_gain_amount', 0, NULL, 'Realized foreign exchange gain (assign income ledger)', NULL, NULL, 1, NOW(), NOW()
FROM accounting_event e
WHERE e.event_code = 'SUPPLIER_PAYMENT'
AND NOT EXISTS (SELECT 1 FROM accounting_event_mapping_line x WHERE x.event_id = e.id AND x.source_field = 'realized_fx_gain_amount');

UPDATE accounting_event_mapping_line ml
JOIN accounting_event e ON e.id = ml.event_id
SET ml.source_field = 'carrying_local_amount', ml.description = 'Debit agent liability at current carrying value'
WHERE e.event_code = 'AGENT_PAYMENT' AND ml.sequence = 10;

UPDATE accounting_event_mapping_line ml
JOIN accounting_event e ON e.id = ml.event_id
SET ml.source_field = 'payment_local_amount', ml.description = 'Credit actual local-currency bank payment'
WHERE e.event_code = 'AGENT_PAYMENT' AND ml.sequence = 20;

INSERT INTO accounting_event_mapping_line
(event_id, account_id, entry_type, sequence, source_field, is_dynamic, dynamic_source, description, fixed_amount, amount_modifier, is_active, created_at, updated_at)
SELECT e.id, NULL, 'DEBIT', 30, 'realized_fx_loss_amount', 0, NULL, 'Realized foreign exchange loss (assign expense ledger)', NULL, NULL, 1, NOW(), NOW()
FROM accounting_event e
WHERE e.event_code = 'AGENT_PAYMENT'
AND NOT EXISTS (SELECT 1 FROM accounting_event_mapping_line x WHERE x.event_id = e.id AND x.source_field = 'realized_fx_loss_amount');

INSERT INTO accounting_event_mapping_line
(event_id, account_id, entry_type, sequence, source_field, is_dynamic, dynamic_source, description, fixed_amount, amount_modifier, is_active, created_at, updated_at)
SELECT e.id, NULL, 'CREDIT', 40, 'realized_fx_gain_amount', 0, NULL, 'Realized foreign exchange gain (assign income ledger)', NULL, NULL, 1, NOW(), NOW()
FROM accounting_event e
WHERE e.event_code = 'AGENT_PAYMENT'
AND NOT EXISTS (SELECT 1 FROM accounting_event_mapping_line x WHERE x.event_id = e.id AND x.source_field = 'realized_fx_gain_amount');
