-- COA approval workflow. No approvers assigned means operations auto-approve.
CREATE TABLE IF NOT EXISTS coa_approval_settings (
  id INT NOT NULL PRIMARY KEY,
  create_enabled TINYINT(1) NOT NULL DEFAULT 0,
  edit_enabled TINYINT(1) NOT NULL DEFAULT 0,
  delete_enabled TINYINT(1) NOT NULL DEFAULT 0,
  approver_ids JSON NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS coa_approval_requests (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  operation ENUM('CREATE','EDIT','DELETE') NOT NULL,
  payload JSON NOT NULL,
  requested_by VARCHAR(128) NULL,
  approver_ids JSON NOT NULL,
  status ENUM('PENDING','APPROVED','REJECTED') NOT NULL DEFAULT 'PENDING',
  reviewed_by VARCHAR(128) NULL,
  reviewed_at DATETIME NULL,
  remarks VARCHAR(1000) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_coa_approval_status_created (status, created_at)
);

INSERT IGNORE INTO coa_approval_settings (id, create_enabled, edit_enabled, delete_enabled, approver_ids)
VALUES (1, 0, 0, 0, JSON_ARRAY());
