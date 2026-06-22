# backend/app/models/ar/ar_unallocated_balance.py
from sqlalchemy import Column, BigInteger, ForeignKey, DECIMAL, String, DateTime, Enum, text
from app.db.base import Base
from enum import Enum as PyEnum   # better to use PyEnum for clarity

class BalanceType(str, PyEnum):
    ADVANCE = "ADVANCE"
    ON_ACCOUNT = "ON_ACCOUNT"

class ARUnallocatedBalance(Base):
    __tablename__ = "ar_unallocated_balance"

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    client_id = Column(BigInteger, nullable=False, index=True)
    company_key = Column(BigInteger, nullable=False, index=True)

    source_receipt_id = Column(
        BigInteger,
        ForeignKey("ar_receipts.receipt_id", ondelete="SET NULL"),
        nullable=True
    )
    
    amount = Column(DECIMAL(19, 4), nullable=False)
    
    balance_type = Column(Enum(BalanceType), nullable=False)

    created_at = Column(
        DateTime,
        server_default=text("CURRENT_TIMESTAMP"),
        nullable=False
    )
    
    updated_at = Column(
        DateTime,
        server_default=text("CURRENT_TIMESTAMP"),
        onupdate=text("CURRENT_TIMESTAMP"),
        nullable=False
    )

    __table_args__ = (
        {"mysql_engine": "InnoDB"},
    )