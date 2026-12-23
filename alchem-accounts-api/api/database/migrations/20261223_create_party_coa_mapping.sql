-- Canonical company-scoped customer/supplier to COA mapping.
-- Review and reconcile legacy duplicates before applying the unique indexes.
CREATE TABLE IF NOT EXISTS party_coa_mapping (
  id BIGINT NOT NULL AUTO_INCREMENT,
  company_key VARCHAR(50) NOT NULL,
  party_type ENUM('CUSTOMER','SUPPLIER') NOT NULL,
  party_id BIGINT NOT NULL,
  coa_account_id INT NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_by BIGINT NULL,
  updated_by BIGINT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_party_coa_mapping_party (company_key, party_type, party_id),
  UNIQUE KEY uq_party_coa_mapping_ledger (company_key, coa_account_id),
  KEY idx_party_coa_mapping_coa (coa_account_id),
  CONSTRAINT fk_party_coa_mapping_coa FOREIGN KEY (coa_account_id)
    REFERENCES chart_of_accounts(id)
) ENGINE=InnoDB;

-- Legacy supplier_coa_mapping currently has a globally unique supplier_key.
-- Do not drop that constraint automatically: first inspect duplicates and verify
-- dependent code. The new canonical table is company-scoped and is authoritative.

-- IMPORTANT LEGACY TABLE NOTE:
-- supplier_coa_mapping.supplier_key is currently globally UNIQUE in the supplied
-- entity. The new canonical mapping is company-scoped. After confirming the
-- actual unique index name with SHOW INDEX FROM supplier_coa_mapping, remove
-- that old single-column UNIQUE index and add a composite unique index:
--   ALTER TABLE supplier_coa_mapping DROP INDEX <actual_unique_index_name>;
--   ALTER TABLE supplier_coa_mapping ADD UNIQUE KEY uq_supplier_company
--     (company_key, supplier_key);
-- Do this only after duplicate checks and after deploying code that always writes
-- company_key. Do not guess the old index name in an automated migration.

CREATE TABLE IF NOT EXISTS party_opening_balance_history (
  id BIGINT NOT NULL AUTO_INCREMENT,
  company_key VARCHAR(50) NOT NULL,
  party_type ENUM('CUSTOMER','SUPPLIER') NOT NULL,
  party_id BIGINT NOT NULL,
  coa_account_id INT NOT NULL,
  fiscal_period_id INT NOT NULL,
  opening_debit DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  opening_credit DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  journal_entry_id BIGINT NULL,
  effective_date DATE NOT NULL,
  operation_status ENUM('POSTED','REVERSED','CANCELLED') NOT NULL DEFAULT 'POSTED',
  revision_no INT NOT NULL DEFAULT 1,
  created_by BIGINT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_party_opening_party (company_key, party_type, party_id),
  KEY idx_party_opening_journal (journal_entry_id),
  KEY idx_party_opening_period (company_key, fiscal_period_id)
) ENGINE=InnoDB;
