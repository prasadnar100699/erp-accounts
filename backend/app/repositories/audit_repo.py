from sqlalchemy.orm import Session

from app.models.audit.audit_log import AuditLog

class AuditRepo:
    def __init__(self, db: Session):
        self.db = db

    def log_action(self, log: AuditLog):
        self.db.add(log)
        self.db.commit()  # Immutable, no updates allowed