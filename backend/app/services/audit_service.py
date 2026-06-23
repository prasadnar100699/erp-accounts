# backend/app/services/audit_service.py
from datetime import datetime
from sqlalchemy.orm import Session
from app.repositories.audit_repo import AuditRepo
from app.models.audit.audit_log import AuditLog

class AuditService:
    def __init__(self, db: Session):
        self.repo = AuditRepo(db)

    def log(
        self,
        user_id: int,
        action: str,
        entity_type: str,
        entity_id: int,
        old_value: dict = None,
        new_value: dict = None,
        fiscal_period_id: int = None,
        description: str = None
    ):
        details = {
            "description": description,
            **({"old_value": old_value} if old_value else {}),
            **({"new_value": new_value} if new_value else {})
        }

        log = AuditLog(
            entity_type=entity_type,
            entity_id=entity_id,
            action=action,
            old_value=old_value,
            new_value=new_value,
            user_id=user_id,
            fiscal_period_id=fiscal_period_id,
            timestamp=datetime.utcnow()
        )
        self.repo.log_action(log)