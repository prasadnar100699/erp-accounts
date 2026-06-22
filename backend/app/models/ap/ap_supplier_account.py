# backend/app/models/ap/ap_supplier_account.py
"""
AP Supplier Account Model - Running totals for each supplier.
Source of truth for how much you owe each supplier (like ar_debtor_account for customers).
"""

from sqlalchemy import (
    Column, Integer, String, DECIMAL, DateTime, Index, text
)
from app.db.base import Base


class APSupplierAccount(Base):
    """
    Summary account for each supplier - source of truth for outstanding payables.
    
    Recalculated after every payment/invoice is recorded.
    Denormalized for fast queries (instead of aggregating ledger every time).
    
    Example:
    supplier_key: 5
    outstanding_amount: 5,000  (sum of unpaid invoices from payment_waiting_list)
    on_account_amount: 2,000   (your credit balance with supplier)
    advance_amount: 0
    last_payment_date: 2026-01-25
    """
    
    __tablename__ = "ap_supplier_account"

    # Primary Key - one row per supplier
    supplier_key = Column(Integer, primary_key=True, index=True)
    
    # Company Reference
    company_key = Column(String(50), nullable=False, index=True)

    # Outstanding Balance (how much you owe)
    outstanding_amount = Column(DECIMAL(19, 4), server_default="0.0000", nullable=False)

    # Credits/Advances in your favor
    on_account_amount = Column(DECIMAL(19, 4), server_default="0.0000", nullable=False)  # Your balance (prepayment)
    advance_amount = Column(DECIMAL(19, 4), server_default="0.0000", nullable=False)     # Advance paid to supplier

    # Combined unallocated balance
    unallocated_amount = Column(DECIMAL(19, 4), server_default="0.0000", nullable=False)

    # Last Activity
    last_payment_date = Column(DateTime, nullable=True)
    
    # Audit Trail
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

    # Indexes
    __table_args__ = (
        Index('idx_ap_supplier_account_company_key', 'company_key'),
        Index('idx_ap_supplier_account_outstanding', 'outstanding_amount'),
        {"mysql_engine": "InnoDB"},
    )
