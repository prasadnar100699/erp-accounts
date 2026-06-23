# app/models/accounting/general_ledger.py
from sqlalchemy import (
    Column, Integer, String, DateTime, Numeric, ForeignKey, Text, Index, func
)
from sqlalchemy.orm import relationship
from app.db.base import Base
from datetime import datetime

class GeneralLedgerEntry(Base):
    __tablename__ = "general_ledger_entries"

    id = Column(Integer, primary_key=True, autoincrement=True)
    posting_date = Column(DateTime, nullable=False, index=True)
    account_id = Column(Integer, ForeignKey("chart_of_accounts.id"), nullable=False, index=True)
    
    # Fiscal Period Reference
    fiscal_period_id = Column(Integer, nullable=True, index=True, comment="FK to fiscal_periods.id")
    
    # Amounts
    debit = Column(Numeric(15, 2), server_default="0.00", nullable=False)
    credit = Column(Numeric(15, 2), server_default="0.00", nullable=False)
    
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
    
    # Reference information
    reference_type = Column(String(50), nullable=False)
    reference_id = Column(Integer, nullable=False)
    reference_number = Column(String(100), nullable=False)
    description = Column(Text, nullable=True)

    # Journal entry link
    journal_entry_id = Column(
        Integer,
        ForeignKey("journal_entries.id", ondelete="SET NULL"),
        nullable=True
    )

    posted_by = Column(Integer, nullable=True)
    created_at = Column(DateTime, server_default=func.current_timestamp(), nullable=False)
    updated_at = Column(DateTime, server_default=func.current_timestamp(), onupdate=func.current_timestamp(), nullable=False)

    # Relationships
    account = relationship("ChartOfAccount", back_populates="ledger_entries")
    journal = relationship("JournalEntry", back_populates="ledger_entries")

    __table_args__ = (
        Index('ix_gl_account_date', "account_id", "posting_date"),
        Index('ix_gl_reference', "reference_type", "reference_id"),
        Index('ix_gl_company_branch', "company_id", "branch_id"),
    )

    def __repr__(self):
        return f"<GeneralLedgerEntry id={self.id} account={self.account_id} debit={self.debit} credit={self.credit}>"

    def to_dict(self):
        """Convert to dictionary representation."""
        return {
            "id": self.id,
            "posting_date": self.posting_date.isoformat() if self.posting_date else None,
            "account_id": self.account_id,
            "debit": float(self.debit),
            "credit": float(self.credit),
            "company_id": self.company_id,
            "branch_id": self.branch_id,
            "currency": self.currency,
            "exchange_rate": float(self.exchange_rate) if self.exchange_rate else 1.0,
            "reference_type": self.reference_type,
            "reference_id": self.reference_id,
            "reference_number": self.reference_number,
            "journal_entry_id": self.journal_entry_id,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }
