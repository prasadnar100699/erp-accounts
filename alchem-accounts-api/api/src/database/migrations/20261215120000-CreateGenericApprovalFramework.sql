-- Reusable, company-scoped approval framework for COA and future modules.
-- Run against the Accounts database (DATABASE_NAME). Never run against users DB.

CREATE TABLE IF NOT EXISTS approval_module_settings (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  company_key INT NOT NULL,
  module_code VARCHAR(60) NOT NULL,
  operation_code VARCHAR(40) NOT NULL,
  approval_enabled TINYINT(1) NOT NULL DEFAULT 0,
  created_by INT NULL,
  updated_by INT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_approval_setting_company_module_operation (company_key, module_code, operation_code),
  KEY idx_approval_setting_module (module_code, company_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS approval_module_approvers (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  company_key INT NOT NULL,
  module_code VARCHAR(60) NOT NULL,
  user_key INT NOT NULL,
  assigned_by INT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_approval_approver_company_module_user (company_key, module_code, user_key),
  KEY idx_approval_approver_lookup (company_key, module_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS approval_requests (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  company_key INT NOT NULL,
  module_code VARCHAR(60) NOT NULL,
  operation_code VARCHAR(40) NOT NULL,
  entity_type VARCHAR(100) NOT NULL,
  entity_id VARCHAR(100) NULL,
  payload JSON NOT NULL,
  requested_by INT NOT NULL,
  status ENUM('PENDING','PROCESSING','APPROVED','REJECTED','CANCELLED') NOT NULL DEFAULT 'PENDING',
  reviewed_by INT NULL,
  reviewed_at DATETIME NULL,
  remarks VARCHAR(1000) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_approval_request_company_module_status (company_key, module_code, status, created_at),
  KEY idx_approval_request_entity (company_key, module_code, entity_type, entity_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS approval_request_approvers (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  request_id BIGINT UNSIGNED NOT NULL,
  user_key INT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_approval_request_approver (request_id, user_key),
  KEY idx_approval_request_approver_user (user_key, request_id),
  CONSTRAINT fk_approval_request_approver_request FOREIGN KEY (request_id)
    REFERENCES approval_requests(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS approval_request_history (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  request_id BIGINT UNSIGNED NOT NULL,
  action_code VARCHAR(40) NOT NULL,
  actor_user_key INT NULL,
  remarks VARCHAR(1000) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_approval_history_request (request_id, created_at),
  CONSTRAINT fk_approval_history_request FOREIGN KEY (request_id)
    REFERENCES approval_requests(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
