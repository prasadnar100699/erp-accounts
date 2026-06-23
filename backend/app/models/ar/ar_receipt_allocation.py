# backend/app/models/ar/ar_receipt_allocation.py
from sqlalchemy import Column, BigInteger, Integer, ForeignKey, DECIMAL, DateTime, text
from app.db.base import Base

class ARReceiptAllocation(Base):
    __tablename__ = "ar_receipt_allocation"

    id = Column(BigInteger, primary_key=True, autoincrement=True)

    receipt_id = Column(
        BigInteger,
        ForeignKey("ar_receipts.receipt_id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )
    
    invoice_state_id = Column(
        BigInteger,
        ForeignKey("ar_invoice_state.invoice_state_id", ondelete="RESTRICT"),
        nullable=False,
        index=True
    )

    allocated_amount = Column(DECIMAL(19, 4), nullable=False)

    created_at = Column(
        DateTime,
        server_default=text("CURRENT_TIMESTAMP"),
        nullable=False
    )
    
    # Fiscal Period Reference
    fiscal_period_id = Column(Integer, nullable=True, index=True, comment="FK to fiscal_periods.id")

    __table_args__ = (
        {"mysql_engine": "InnoDB"},
    )
