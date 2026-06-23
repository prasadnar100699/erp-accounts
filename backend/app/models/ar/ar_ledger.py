from sqlalchemy import Column, BigInteger, String, DECIMAL, Date, Text, DateTime, Enum, text, ForeignKey, Integer
from app.db.base import Base
from enum import Enum as PyEnum


class LedgerSourceType(str, PyEnum):
    INVOICE = "INVOICE"
    RECEIPT = "RECEIPT"
    ADJUSTMENT = "ADJUSTMENT"


class ARLedger(Base):
    __tablename__ = "ar_ledger"

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    client_id = Column(BigInteger, nullable=False, index=True)
    company_key = Column(String(50), nullable=False, index=True)  # Fixed to String(50) for consistency

    entry_date = Column(Date, nullable=False)
    particulars = Column(String(255), nullable=True)
    description = Column(Text, nullable=True)

    debit = Column(DECIMAL(19, 4), server_default="0.0000")
    credit = Column(DECIMAL(19, 4), server_default="0.0000")
    running_balance = Column(DECIMAL(19, 4), nullable=True)

    source_type = Column(Enum(LedgerSourceType), nullable=False)
    source_id = Column(BigInteger, nullable=True)  # receipt_id or invoice_state_id
    
    # Fiscal Period Reference
    fiscal_period_id = Column(Integer, nullable=True, index=True, comment="FK to fiscal_periods.id")

    created_at = Column(
        DateTime,
        server_default=text("CURRENT_TIMESTAMP"),
        nullable=False
    )

    __table_args__ = (
        {"mysql_engine": "InnoDB"},
    )