# backend/app/models/ar/ar_invoice_state.py
"""
AR Invoice State Model - Invoice outstanding balance ledger.
This table is the source of truth for AR...
"""

from sqlalchemy import (
    Column, BigInteger, String, Date, DateTime, Numeric,
    ForeignKey, Boolean, Index, Text, text
)
from app.db.base import Base

class ARInvoiceState(Base):
    __tablename__ = "ar_invoice_state"

    # Primary Key - changed to BigInteger for consistency
    invoice_state_id = Column(BigInteger, primary_key=True, index=True)

    # Invoice Reference (immutable snapshot)
    source_invoice_id = Column(BigInteger, nullable=False, unique=True, index=True)
    invoice_no = Column(String(50), nullable=False, index=True)
    invoice_date = Column(Date, nullable=False, index=True)
    due_date = Column(Date, nullable=False, index=True)

    # Client Reference
    client_id = Column(BigInteger, nullable=False, index=True)

    # Company Reference
    company_key = Column(String(50), nullable=False, index=True)

    # Amount Fields
    invoice_amount = Column(Numeric(15, 2), nullable=False)
    received_amount = Column(Numeric(15, 2), server_default="0.00", nullable=False)
    outstanding_amount = Column(Numeric(15, 2), nullable=False, index=True)

    payment_status = Column(String(20), nullable=False, index=True)

    currency_code = Column(String(3), nullable=False, server_default="USD")
    exchange_rate = Column(Numeric(10, 6), nullable=False, server_default="1.000000")

    base_amount = Column(Numeric(15, 2), nullable=False)
    base_outstanding = Column(Numeric(15, 2), nullable=False)

    gl_posted = Column(Boolean, server_default="0", nullable=False)

    # Audit Trail - fixed defaults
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
    last_receipt_date = Column(DateTime, nullable=True)

    notes = Column(Text, nullable=True)

    __table_args__ = (
        Index('idx_ar_invoice_state_source_unique', 'source_invoice_id', unique=True),
        Index('idx_ar_invoice_state_client_id', 'client_id'),
        Index('idx_ar_invoice_state_outstanding', 'outstanding_amount'),
        Index('idx_ar_invoice_state_due_date', 'due_date'),
        Index('idx_ar_invoice_state_payment_status', 'payment_status'),
        {"mysql_engine": "InnoDB"},
    )