# backend/app/models/audit/audit_log.py
from sqlalchemy import Column, Integer, String, DateTime, func
from sqlalchemy.types import JSON
from app.db.base import Base   

class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    
    entity_type = Column(String(64), nullable=False)    
    entity_id   = Column(Integer, nullable=False)
    action      = Column(String(64), nullable=False) 
    old_value   = Column(JSON, nullable=True)
    new_value   = Column(JSON, nullable=True)
    user_id     = Column(Integer, nullable=False)
    fiscal_period_id = Column(Integer, nullable=True, index=True, comment="FK to fiscal_periods.id")
    
    timestamp = Column(DateTime, server_default=func.now(), nullable=False)