# backend/app/models/ap/ap_receipt_allocation.py
"""
AP Receipt Allocation Model - Maps which payment (receipt) settled which supplier invoice.
Allows partial payments and multi-invoice payments.
"""

from sqlalchemy import (
    Column, BigInteger, Integer, DECIMAL, DateTime, Index, text
)
from app.db.base import Base


class APReceiptAllocation(Base):
    """
    Maps payments (receipts) to payable invoices.
    
    One payment can settle one or more invoices (multi-invoice payment).
    One invoice can be settled by multiple payments (partial payments).
    
    Example:
    payment_id: 501 (₹5,000 payment)
    ├─ invoice_waiting_id: 101, allocated_amount: ₹5,000 (fully settled)
    
    OR multi-invoice:
    payment_id: 502 (₹10,000 payment)
    ├─ invoice_waiting_id: 101, allocated_amount: ₹6,000
    ├─ invoice_waiting_id: 102, allocated_amount: ₹4,000
    """
    
    __tablename__ = "ap_receipt_allocation"

    # Primary Key
    id = Column(BigInteger, primary_key=True, autoincrement=True, index=True)

    # Foreign Keys
    payment_id = Column(
        BigInteger,
        nullable=False,
        index=True
    )  # References ap_payments.id
    
    invoice_waiting_id = Column(
        Integer,
        nullable=False,
        index=True
    )  # References payment_waiting_list.payment_waiting_id (from inventory DB)

    # Amount allocated from this payment to this invoice
    allocated_amount = Column(DECIMAL(19, 4), nullable=False)

    # Audit Trail
    created_at = Column(
        DateTime,
        server_default=text("CURRENT_TIMESTAMP"),
        nullable=False
    )

    # Indexes for fast reconciliation queries
    __table_args__ = (
        Index('idx_ap_receipt_allocation_payment_id', 'payment_id'),
        Index('idx_ap_receipt_allocation_invoice_id', 'invoice_waiting_id'),
        Index('idx_ap_receipt_allocation_payment_invoice', 'payment_id', 'invoice_waiting_id', unique=True),
        {"mysql_engine": "InnoDB"},
    )
