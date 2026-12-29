-- Accounts database migration. Do NOT run this against alchem_hrms.
-- Stores discovered HRMS field metadata; it does not alter HRMS tables.
CREATE TABLE IF NOT EXISTS payroll_source_field_registry (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  company_key BIGINT UNSIGNED NOT NULL,
  source_schema VARCHAR(128) NOT NULL,
  source_table VARCHAR(128) NOT NULL,
  source_field VARCHAR(128) NOT NULL,
  data_type VARCHAR(64) NOT NULL,
  column_type VARCHAR(128) NULL,
  is_nullable TINYINT(1) NOT NULL DEFAULT 1,
  is_numeric_candidate TINYINT(1) NOT NULL DEFAULT 0,
  component_name VARCHAR(150) NULL,
  component_type VARCHAR(40) NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'DISCOVERED',
  first_discovered_at DATETIME NOT NULL,
  last_discovered_at DATETIME NOT NULL,
  reviewed_by BIGINT UNSIGNED NULL,
  reviewed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_payroll_source_field_company (company_key, source_schema, source_table, source_field),
  KEY idx_payroll_source_field_status (company_key, status),
  KEY idx_payroll_source_field_table (source_schema, source_table)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
