# backend/app/models/ap/ap_payment_audit.py
from sqlalchemy import Column, BigInteger, Integer, String, DateTime, text, Index
from app.db.base import Base


class APPaymentAudit(Base):
    __tablename__ = "ap_payment_audit"

    id = Column(BigInteger, primary_key=True, autoincrement=True)

    payment_id  = Column(BigInteger, nullable=False, index=True)
    action      = Column(String(80), nullable=False)   # created, bank_changed, slip_generated, completed, etc.

    old_status  = Column(String(50), nullable=True)
    new_status  = Column(String(50), nullable=True)

    performed_by = Column(Integer, nullable=False)
    performed_at = Column(DateTime, server_default=text("CURRENT_TIMESTAMP"), nullable=False)

    __table_args__ = (
        Index('idx_ap_payment_audit_payment_id', 'payment_id'),
        Index('idx_ap_payment_audit_action_date', 'action', 'performed_at'),
        {"mysql_engine": "InnoDB"},
    )