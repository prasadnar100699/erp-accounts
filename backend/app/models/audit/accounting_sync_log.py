# backend/app/models/audit/accounting_sync_log.py
from sqlalchemy import (
    Column,
    BigInteger,
    String,
    Text,
    JSON,
    TIMESTAMP,
    text,
)

from app.db.base import Base

class AccountingSyncLog(Base):
    __tablename__ = "accounting_sync_log"
    id = Column(BigInteger, primary_key=True, autoincrement=True)
    source_module = Column(String(50), nullable=True)
    source_id = Column(BigInteger, nullable=True)
    event_code = Column(String(100), nullable=True)
    reference_no = Column(String(255), nullable=True)
    status = Column(String(50), nullable=True)
    journal_entry_id = Column(BigInteger, nullable=True)
    payload_json = Column(JSON, nullable=True)
    response_json = Column(JSON, nullable=True)
    error_message = Column(Text, nullable=True)
    created_at = Column(
        TIMESTAMP,
        nullable=True,
        server_default=text("CURRENT_TIMESTAMP")
    )

    def __repr__(self):
        return (
            f"<AccountingSyncLog("
            f"id={self.id}, "
            f"event_code='{self.event_code}', "
            f"status='{self.status}')>"
        )