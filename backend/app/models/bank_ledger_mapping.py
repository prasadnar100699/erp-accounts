# backend/app/models/bank_ledger_mapping.py
"""
Bank Ledger Mapping Model

Maps each bank to its default ledger account (chart_of_accounts).
When a user selects a bank for a payment/receipt, the system automatically
assigns the mapped ledger account without requiring manual selection.
"""
from sqlalchemy import Column, BigInteger, Integer, Boolean, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.db.base import Base


class BankLedgerMapping(Base):
    """
    Maps each bank (from bank_master) to a default ledger account in COA.
    
    Attributes:
        id: Unique identifier
        bank_id: References bank_master.bank_key (no FK constraint – external DB)
        ledger_account_id: References chart_of_accounts.id (FK to our DB)
        is_default: Whether this is the primary mapping for the bank
        created_at: Timestamp when mapping was created
        updated_at: Timestamp when mapping was last modified
    """
    __tablename__ = "bank_ledger_mapping"

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    
    # bank_id references bank_master.bank_key from external purchase DB
    # No foreign key constraint since bank_master is in a different database
    bank_id = Column(Integer, nullable=False, index=True)
    
    # ledger_account_id references chart_of_accounts.id in our accounts DB
    ledger_account_id = Column(
        Integer,
        ForeignKey("chart_of_accounts.id", ondelete="RESTRICT"),
        nullable=False,
        index=True
    )
    
    # Fiscal Period Reference (optional - for period-specific bank mappings)
    fiscal_period_id = Column(Integer, ForeignKey("fiscal_periods.id"), nullable=True, index=True)
    
    # Flag to indicate if this is the primary mapping for the bank
    is_default = Column(Boolean, server_default="1", nullable=False)
    
    # Timestamps
    created_at = Column(DateTime, server_default=func.now(), nullable=False)
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now(), nullable=False)

    # Relationship to chart_of_accounts
    ledger_account = relationship(
        "ChartOfAccount",
        foreign_keys=[ledger_account_id],
        lazy="joined",
    )

    def to_dict(self) -> dict:
        """Convert mapping to dictionary for API responses"""
        return {
            "id": self.id,
            "bank_id": self.bank_id,
            "ledger_account_id": self.ledger_account_id,
            "ledger_code": self.ledger_account.code if self.ledger_account else None,
            "ledger_name": self.ledger_account.name if self.ledger_account else None,
            "is_default": self.is_default,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }

    def __repr__(self) -> str:
        return (
            f"<BankLedgerMapping(bank_id={self.bank_id}, "
            f"ledger_account_id={self.ledger_account_id}, "
            f"is_default={self.is_default})>"
        )
