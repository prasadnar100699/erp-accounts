# backend/app/models/ap/ap_ledger.py
"""
AP Ledger Model - Complete transaction audit trail for supplier payments.
Mirrors AR ledger but with OPPOSITE debit/credit logic (suppliers owe YOU money, you OWE suppliers).
"""

from sqlalchemy import (
    Column, BigInteger, Integer, String, DECIMAL, Date, DateTime, Text, 
    Enum, Index, text
)
from enum import Enum as PyEnum
from app.db.base import Base


class APLedgerSourceType(str, PyEnum):
    """Source types for AP ledger entries."""
    INVOICE = "INVOICE"      # Supplier invoice (amount you owe) = DEBIT
    PAYMENT = "PAYMENT"      # Payment you make = CREDIT
    ADJUSTMENT = "ADJUSTMENT"


class APLedger(Base):
    """
    AP Ledger table - immutable transaction record for each supplier.
    
    Debit (Dr) = You OWE supplier (increases payable) - from invoices
    Credit (Cr) = You PAY supplier (decreases payable) - from payments
    
    Running Balance = Sum(Debit) - Sum(Credit) = How much you owe
    
    Example:
    | Date       | Particulars      | Debit   | Credit | Running Balance |
    |------------|------------------|---------|--------|-----------------|
    | 2026-01-10 | Invoice SUP-001  | 10,000  | 0      | 10,000 Cr       |
    | 2026-01-15 | Payment PAY-001  | 0       | 5,000  | 5,000 Cr        |
    """
    
    __tablename__ = "ap_ledger"

    # Primary Key
    id = Column(BigInteger, primary_key=True, autoincrement=True, index=True)

    # Supplier Reference
    supplier_key = Column(Integer, nullable=False, index=True)
    
    # Company Reference
    company_key = Column(String(50), nullable=False, index=True)

    # Transaction Details
    entry_date = Column(Date, nullable=False, index=True)
    particulars = Column(String(255), nullable=True)  # E.g., "Invoice INV-123" or "Payment PAY-2026-0001"
    description = Column(Text, nullable=True)

    # Amount Fields (Tally-style debit/credit)
    debit = Column(DECIMAL(19, 4), server_default="0.0000", nullable=False)   # Invoice (you owe)
    credit = Column(DECIMAL(19, 4), server_default="0.0000", nullable=False)  # Payment (you pay)
    running_balance = Column(DECIMAL(19, 4), nullable=True)  # Running total of (debit - credit)

    # Source Reference
    source_type = Column(Enum(APLedgerSourceType), nullable=False, index=True)
    source_id = Column(BigInteger, nullable=True)  # References ap_payments.id or payment_waiting_list.id

    # Fiscal Period Reference
    fiscal_period_id = Column(Integer, nullable=True, index=True, comment="FK to fiscal_periods.id")

    # Audit Trail
    created_at = Column(
        DateTime,
        server_default=text("CURRENT_TIMESTAMP"),
        nullable=False,
        index=True
    )

    # Indexes for fast queries
    __table_args__ = (
        Index('idx_ap_ledger_supplier_key', 'supplier_key'),
        Index('idx_ap_ledger_entry_date', 'entry_date'),
        Index('idx_ap_ledger_source_type', 'source_type'),
        Index('idx_ap_ledger_supplier_date', 'supplier_key', 'entry_date'),
        {"mysql_engine": "InnoDB"},
    )
