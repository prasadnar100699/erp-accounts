# app/models/ar/ar_adjustment.py  (new model)

from sqlalchemy import Column, BigInteger, Integer, ForeignKey, DECIMAL, Date, DateTime, String, text
from app.db.base import Base

class ARManualAdjustment(Base):
    __tablename__ = "ar_manual_adjustments"

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    client_id = Column(BigInteger, nullable=False, index=True)
    company_key = Column(String(50), nullable=False, index=True)

    adjusted_amount = Column(DECIMAL(19,4), nullable=False)
    from_type = Column(String(20), nullable=False)          # "ADVANCE" or "ON_ACCOUNT"
    to_invoice_state_id = Column(BigInteger, ForeignKey("ar_invoice_state.invoice_state_id"), nullable=False)

    adjustment_date = Column(Date, nullable=False)
    remarks = Column(String(500), nullable=True)

    created_by = Column(String(100), nullable=False)
    created_at = Column(DateTime, server_default=text("CURRENT_TIMESTAMP"), nullable=False)
    
    # Fiscal Period Reference
    fiscal_period_id = Column(Integer, nullable=True, index=True, comment="FK to fiscal_periods.id")

    __table_args__ = (
        {"mysql_engine": "InnoDB"},
    )