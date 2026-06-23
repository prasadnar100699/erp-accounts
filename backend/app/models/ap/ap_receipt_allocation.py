# backend/app/models/ap/ap_receipt_allocation.py
from sqlalchemy import Column, BigInteger, Integer, DECIMAL, DateTime, Index, text
from app.db.base import Base


class APReceiptAllocation(Base):
    __tablename__ = "ap_receipt_allocation"

    id = Column(BigInteger, primary_key=True, autoincrement=True, index=True)

    payment_id = Column(
        BigInteger,
        nullable=False,
        index=True
    )  # → ap_payments.id

    invoice_waiting_id = Column(
        Integer,
        nullable=False,
        index=True
    )  # → payment_waiting_list.payment_waiting_id

    allocated_amount = Column(DECIMAL(19, 4), nullable=False)

    created_at = Column(
        DateTime,
        server_default=text("CURRENT_TIMESTAMP"),
        nullable=False
    )
    
    # Fiscal Period Reference
    fiscal_period_id = Column(Integer, nullable=True, index=True, comment="FK to fiscal_periods.id")

    __table_args__ = (
        Index('idx_ap_receipt_allocation_payment_id', 'payment_id'),
        Index('idx_ap_receipt_allocation_invoice_id', 'invoice_waiting_id'),
        Index('idx_ap_receipt_allocation_payment_invoice', 'payment_id', 'invoice_waiting_id', unique=True),
        {"mysql_engine": "InnoDB"},
    )