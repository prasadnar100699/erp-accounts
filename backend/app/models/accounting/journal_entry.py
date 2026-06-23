# backend/app/models/accounting/journal_entry.py
from sqlalchemy import Column, Integer, Date, String, Boolean, ForeignKey, DateTime, text, Numeric
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.db.base import Base
from datetime import datetime


class JournalEntry(Base):
    __tablename__ = "journal_entries"

    id = Column(Integer, primary_key=True, index=True)
    date = Column(Date, nullable=False, index=True)
    description = Column(String(500), nullable=True)
    
    # Multi-company and multi-currency dimensions
    company_id = Column(Integer, nullable=True, index=True, comment="Company for multi-company ERP")
    branch_id = Column(Integer, nullable=True, index=True, comment="Branch for multi-branch accounting")
    currency = Column(String(3), nullable=False, server_default="INR", comment="Transaction currency")
    exchange_rate = Column(
        Numeric(18, 6),
        nullable=False,
        server_default="1.000000",
        comment="Exchange rate if different from base currency"
    )
    
    # Reference to source document
    reference_type = Column(String(50), nullable=True, index=True, comment="e.g. SALES_INVOICE, PURCHASE_INVOICE")
    reference_id = Column(Integer, nullable=True, index=True, comment="ID of source document")
    reference_number = Column(String(100), nullable=True, comment="Number of source document")
    

    # Voucher system fields
    voucher_type = Column(String(20), nullable=True, index=True)
    voucher_number = Column(String(32), nullable=True, index=True)

    # Posting status
    is_posted = Column(Boolean, server_default=text("0"), nullable=False, index=True)
    is_system_generated = Column(Boolean, server_default=text("0"), nullable=False, index=True)
    posted_at = Column(DateTime, nullable=True)
    posted_by = Column(Integer, nullable=True)

    # Fiscal Period Reference
    fiscal_period_id = Column(Integer, nullable=True, index=True, comment="FK to fiscal_periods.id")
    
    # Audit timestamps
    created_at = Column(DateTime, server_default=func.now(), nullable=False)
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now(), nullable=False)

    # Relationships
    lines = relationship(
        "JournalLine",
        back_populates="journal",
        cascade="all, delete-orphan",
        passive_deletes=True
    )
    ledger_entries = relationship(
        "GeneralLedgerEntry",
        back_populates="journal",
        cascade="save-update, merge"
    )

    def __repr__(self):
        return f"<JournalEntry id={self.id} date={self.date} posted={self.is_posted}>"

    def to_dict(self):
        """Convert to dictionary representation."""
        return {
            "id": self.id,
            "date": self.date.isoformat() if self.date else None,
            "description": self.description,
            "company_id": self.company_id,
            "branch_id": self.branch_id,
            "currency": self.currency,
            "exchange_rate": float(self.exchange_rate) if self.exchange_rate else 1.0,
            "reference_type": self.reference_type,
            "reference_id": self.reference_id,
            "reference_number": self.reference_number,
            "is_posted": self.is_posted,
            "is_system_generated": self.is_system_generated,
            "posted_at": self.posted_at.isoformat() if self.posted_at else None,
            "posted_by": self.posted_by,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }