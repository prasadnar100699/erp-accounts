# backend/app/models/ar/ar_debtor_account.py

from sqlalchemy import Column, BigInteger, DECIMAL, Integer, Date, DateTime, Enum, text, String, ForeignKey
from sqlalchemy.orm import relationship
from app.db.base import Base
from enum import Enum as PyEnum

class DebtorAccountStatus(str, PyEnum):
    ACTIVE = "ACTIVE"
    ON_HOLD = "ON_HOLD"
    BLOCKED = "BLOCKED"

class ARDebtorAccount(Base):
    __tablename__ = "ar_debtor_account"

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    client_id = Column(BigInteger, nullable=False, index=True)
    company_key = Column(String(50), nullable=False, index=True)  # Fixed to String(50) for consistency

    credit_limit = Column(DECIMAL(19, 4), nullable=True)
    credit_period = Column(Integer, nullable=True)

    total_debit = Column(DECIMAL(19, 4), server_default="0.0000")
    total_credit = Column(DECIMAL(19, 4), server_default="0.0000")
    outstanding_amount = Column(DECIMAL(19, 4), server_default="0.0000")
    advance_amount = Column(DECIMAL(19, 4), server_default="0.0000")
    on_account_amount = Column(DECIMAL(19, 4), server_default="0.0000")
    unallocated_amount = Column(DECIMAL(19, 4), server_default="0.0000")

    last_payment_date = Column(Date, nullable=True)
    last_invoice_date = Column(Date, nullable=True)

    status = Column(
        Enum(DebtorAccountStatus),
        nullable=False,
        server_default=text("'ACTIVE'")
    )

    # Ledger account for GL posting - points to a postable AR account
    # Used by EventPostingService when resolving dynamic customer_ledger source
    ledger_account_id = Column(
        Integer,
        ForeignKey("chart_of_accounts.id", ondelete="RESTRICT"),
        nullable=True,
        index=True,
        comment="Postable AR account for GL journal lines"
    )

    # Fixed timestamp defaults – use text() to avoid quotes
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

    # Relationship to chart_of_accounts
    ledger_account = relationship(
        "ChartOfAccount",
        foreign_keys=[ledger_account_id],
        lazy="joined"
    )

    __table_args__ = (
        {"mysql_engine": "InnoDB"},
    )