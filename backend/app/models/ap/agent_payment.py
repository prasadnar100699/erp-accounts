# backend/app/models/ap/agent_payment.py
from sqlalchemy import (
    Column,
    BigInteger,
    String,
    Date,
    DateTime,
    Numeric,
    Text,
    Boolean,
    func,
    text
)
from app.db.base import Base


class AgentPayment(Base):
    __tablename__ = "agent_payments"

    id = Column(
        BigInteger,
        primary_key=True,
        autoincrement=True
    )

    payment_waiting_id = Column(
        BigInteger,
        nullable=False,
        index=True
    )

    agent_key = Column(
        BigInteger,
        nullable=False,
        index=True
    )

    company_key = Column(
        BigInteger,
        nullable=False,
        index=True
    )

    invoice_number = Column(
        String(100),
        nullable=True,
        index=True
    )

    invoice_date = Column(
        Date,
        nullable=True
    )

    amount = Column(
        Numeric(18, 2),
        nullable=False
    )

    payment_mode = Column(
        String(50),
        nullable=False
    )

    ledger_account_id = Column(
        BigInteger,
        nullable=True
    )

    bank_id = Column(
        BigInteger,
        nullable=True
    )

    bank_name = Column(
        String(255),
        nullable=True
    )

    reference_no = Column(
        String(255),
        nullable=True
    )

    narration = Column(
        Text,
        nullable=True
    )

    voucher_number = Column(
        String(100),
        nullable=True,
        index=True
    )

    fiscal_period_id = Column(
        BigInteger,
        nullable=True,
        index=True
    )

    currency_code = Column(
        String(10),
        nullable=True
    )

    exchange_rate = Column(
        Numeric(18, 6),
        nullable=True,
        server_default="1.000000"
    )

    payment_status = Column(
        String(50),
        nullable=False,
        server_default="PAID",
        index=True
    )

    journal_entry_id = Column(
        BigInteger,
        nullable=True,
        index=True
    )

    is_posted = Column(
        Boolean,
        nullable=False,
        server_default=text("0"),
        index=True
    )

    bank_slip_path = Column(
        String(500),
        nullable=True
    )

    created_by = Column(
        BigInteger,
        nullable=True,
        index=True
    )

    created_at = Column(
        DateTime,
        server_default=func.now(),
        nullable=False
    )

    updated_at = Column(
        DateTime,
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False
    )
    transaction_no = Column(
    String(255),
    nullable=True,
    index=True
    )

    utr_no = Column(
        String(255),
        nullable=True,
        index=True
    )

    transaction_date = Column(
        DateTime,
        nullable=True
    )

    payment_proof_path = Column(
        String(500),
        nullable=True
    )

    payment_confirmed_by = Column(
        BigInteger,
        nullable=True,
        index=True
    )

    payment_confirmed_at = Column(
        DateTime,
        nullable=True
    )

    payment_remarks = Column(
        Text,
        nullable=True
    )

    def to_dict(self):
        return {
            "id": self.id,
            "payment_waiting_id": self.payment_waiting_id,
            "agent_key": self.agent_key,
            "company_key": self.company_key,
            "invoice_number": self.invoice_number,
            "invoice_date": self.invoice_date.isoformat() if self.invoice_date else None,
            "amount": float(self.amount or 0),
            "payment_mode": self.payment_mode,
            "ledger_account_id": self.ledger_account_id,
            "bank_id": self.bank_id,
            "bank_name": self.bank_name,
            "reference_no": self.reference_no,
            "narration": self.narration,
            "voucher_number": self.voucher_number,
            "fiscal_period_id": self.fiscal_period_id,
            "currency_code": self.currency_code,
            "exchange_rate": float(self.exchange_rate) if self.exchange_rate else 1.0,
            "payment_status": self.payment_status,
            "journal_entry_id": self.journal_entry_id,
            "is_posted": bool(self.is_posted),
            "bank_slip_path": self.bank_slip_path,
            "created_by": self.created_by,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
            "transaction_no": self.transaction_no,
            "utr_no": self.utr_no,
            "transaction_date": self.transaction_date.isoformat() if self.transaction_date else None,
            "payment_proof_path": self.payment_proof_path,
            "payment_confirmed_by": self.payment_confirmed_by,
            "payment_confirmed_at": self.payment_confirmed_at.isoformat() if self.payment_confirmed_at else None,
            "payment_remarks": self.payment_remarks,
        }

    def __repr__(self):
        return f"<AgentPayment id={self.id} voucher={self.voucher_number} amount={self.amount} posted={self.is_posted}>"