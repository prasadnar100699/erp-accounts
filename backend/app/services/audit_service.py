from datetime import datetime
from sqlalchemy.orm import Session

from app.repositories.audit_repo import AuditRepo
from app.models.audit.audit_log import AuditLog

class AuditService:
    def __init__(self, db: Session):
        self.repo = AuditRepo(db)

    def log(self, user_id: str, action: str, entity: str, details: dict):
        log = AuditLog(
            timestamp=datetime.utcnow(),
            user_id=user_id,
            action=action,
            entity=entity,
            details=details
        )
        self.repo.log_action(log)