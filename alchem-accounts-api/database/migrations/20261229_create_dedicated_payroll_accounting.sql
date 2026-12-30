-- Dedicated payroll accounting configuration. All tables belong to Alchem Accounts.
-- HRMS remains a read-only source; no DDL/DML is executed against alchem_hrms.
CREATE TABLE IF NOT EXISTS payroll_component_master (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  company_key BIGINT NOT NULL,
  component_code VARCHAR(100) NOT NULL,
  component_name VARCHAR(180) NOT NULL,
  source_table VARCHAR(100) NOT NULL DEFAULT 'salary',
  source_column VARCHAR(100) NOT NULL,
  component_category ENUM('EARNING','DEDUCTION','RECOVERY','EMPLOYER_CONTRIBUTION','CALCULATED') NOT NULL,
  calculation_type ENUM('DIRECT','DERIVED','FORMULA') NOT NULL DEFAULT 'DIRECT',
  employee_level TINYINT(1) NOT NULL DEFAULT 0,
  is_system TINYINT(1) NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  discovery_status ENUM('DISCOVERED','REGISTERED','RETIRED') NOT NULL DEFAULT 'REGISTERED',
  created_by BIGINT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_payroll_component_source (company_key, source_table, source_column),
  UNIQUE KEY uq_payroll_component_code (company_key, component_code),
  KEY ix_payroll_component_company (company_key, is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS payroll_accounting_mapping (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  company_key BIGINT NOT NULL,
  mapping_name VARCHAR(180) NOT NULL,
  mapping_version INT NOT NULL,
  effective_from DATE NOT NULL,
  effective_to DATE NULL,
  status ENUM('DRAFT','PENDING_APPROVAL','APPROVED','REJECTED','SUPERSEDED') NOT NULL DEFAULT 'DRAFT',
  created_by BIGINT NULL,
  approved_by BIGINT NULL,
  approved_at DATETIME NULL,
  rejection_reason TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_payroll_mapping_version (company_key, mapping_version),
  KEY ix_payroll_mapping_effective (company_key, status, effective_from, effective_to)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS payroll_accounting_mapping_line (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  mapping_id BIGINT UNSIGNED NOT NULL,
  component_id BIGINT UNSIGNED NOT NULL,
  ledger_id BIGINT NOT NULL,
  posting_side ENUM('DEBIT','CREDIT') NOT NULL,
  amount_rule ENUM('DIRECT','PERCENTAGE','FORMULA') NOT NULL DEFAULT 'DIRECT',
  percentage DECIMAL(9,4) NULL,
  formula_expression VARCHAR(500) NULL,
  employee_ledger_required TINYINT(1) NOT NULL DEFAULT 0,
  narration VARCHAR(500) NULL,
  sequence_no INT NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_payroll_mapping_line_mapping (mapping_id, is_active),
  KEY ix_payroll_mapping_line_component (component_id),
  CONSTRAINT fk_payroll_mapping_line_header FOREIGN KEY (mapping_id) REFERENCES payroll_accounting_mapping(id),
  CONSTRAINT fk_payroll_mapping_line_component FOREIGN KEY (component_id) REFERENCES payroll_component_master(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS payroll_accounting_mapping_approval (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  mapping_id BIGINT UNSIGNED NOT NULL,
  action ENUM('SUBMITTED','APPROVED','REJECTED','RECALLED') NOT NULL,
  actor_user_id BIGINT NULL,
  comments TEXT NULL,
  acted_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_payroll_mapping_approval_mapping (mapping_id, acted_at),
  CONSTRAINT fk_payroll_mapping_approval_header FOREIGN KEY (mapping_id) REFERENCES payroll_accounting_mapping(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS payroll_accounting_posting (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  company_key BIGINT NOT NULL,
  payroll_year INT NOT NULL,
  payroll_month INT NOT NULL,
  mapping_id BIGINT UNSIGNED NOT NULL,
  journal_entry_id BIGINT NULL,
  voucher_number VARCHAR(100) NULL,
  status ENUM('PREVIEWED','POSTED','REVERSED','FAILED') NOT NULL DEFAULT 'PREVIEWED',
  total_debit DECIMAL(20,4) NOT NULL DEFAULT 0,
  total_credit DECIMAL(20,4) NOT NULL DEFAULT 0,
  reversed_posting_id BIGINT UNSIGNED NULL,
  created_by BIGINT NULL,
  posted_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_payroll_period_mapping_post (company_key, payroll_year, payroll_month, mapping_id, status),
  KEY ix_payroll_posting_period (company_key, payroll_year, payroll_month)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS payroll_accounting_posting_line (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  posting_id BIGINT UNSIGNED NOT NULL,
  component_id BIGINT UNSIGNED NULL,
  source_table VARCHAR(100) NOT NULL,
  source_column VARCHAR(100) NOT NULL,
  source_amount DECIMAL(20,4) NOT NULL DEFAULT 0,
  ledger_id BIGINT NOT NULL,
  employee_id BIGINT NULL,
  debit_amount DECIMAL(20,4) NOT NULL DEFAULT 0,
  credit_amount DECIMAL(20,4) NOT NULL DEFAULT 0,
  mapping_line_id BIGINT UNSIGNED NULL,
  narration VARCHAR(500) NULL,
  PRIMARY KEY (id),
  KEY ix_payroll_posting_lines_posting (posting_id),
  CONSTRAINT fk_payroll_posting_line_header FOREIGN KEY (posting_id) REFERENCES payroll_accounting_posting(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
