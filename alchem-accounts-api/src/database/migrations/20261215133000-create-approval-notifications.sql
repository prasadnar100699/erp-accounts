-- Targeted in-app notifications for the shared approval framework.
-- Recipients are restricted by application logic to the request creator and assigned approvers.
CREATE TABLE IF NOT EXISTS approval_notifications (
  id BIGINT NOT NULL AUTO_INCREMENT,
  company_key INT NOT NULL,
  recipient_user_key INT NOT NULL,
  request_id BIGINT NULL,
  notification_type VARCHAR(40) NOT NULL,
  title VARCHAR(180) NOT NULL,
  message VARCHAR(500) NOT NULL,
  read_at DATETIME(6) NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  KEY idx_approval_notification_recipient_unread (company_key, recipient_user_key, read_at, created_at),
  KEY idx_approval_notification_request (request_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
