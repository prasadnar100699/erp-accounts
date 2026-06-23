# backend/app/models/ap/ap_invoice_state.py
from sqlalchemy import Column, BigInteger, String, Date, DECIMAL, DateTime
from sqlalchemy.sql import func
from sqlalchemy.orm import relationship
from app.db.base import Base


class APInvoiceState(Base):
    __tablename__ = "ap_invoice_state"

    id = Column(BigInteger, primary_key=True, autoincrement=True)

    source_invoice_id = Column(BigInteger, nullable=False)
    supplier_key = Column(BigInteger, nullable=False)

    invoice_number = Column(String(255))
    invoice_date = Column(Date)

    currency_code = Column(String(10), nullable=False)

    total_amount = Column(DECIMAL(18, 2))
    outstanding_amount = Column(DECIMAL(18, 2))

    exchange_rate = Column(DECIMAL(18, 6))
    invoice_fx_rate = Column(DECIMAL(18, 6))
    payment_fx_rate = Column(DECIMAL(18, 6))
    payment_date = Column(Date)
    
    base_outstanding = Column(DECIMAL(18, 2))

    last_revaluated_rate = Column(DECIMAL(18, 6))
    last_revaluated_at = Column(Date)

    realized_fx_total = Column(DECIMAL(18, 2), default=0)
    last_revaluated_base = Column(DECIMAL(18, 2))

    status = Column(String(50), default="OPEN")
    is_closed = Column(String(1), default="N")

    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, onupdate=func.now())

    # ✅ THIS IS ALL YOU NEED
    adjustments = relationship(
        "APNoteAdjustment",
        back_populates="invoice",
        cascade="all, delete-orphan"
    )