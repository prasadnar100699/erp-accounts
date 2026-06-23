# backend/app/models/ap/ap_supplier_summary.py
from sqlalchemy import Column, Integer, String, DECIMAL, Date, DateTime
from sqlalchemy.sql import func
from app.db.base import Base


class APSupplierSummary(Base):
    __tablename__ = "ap_supplier_summary"

    supplier_key = Column(Integer, primary_key=True)
    company_key  = Column(String(50), nullable=False)

    total_outstanding   = Column(DECIMAL(19, 4), server_default="0.0000", nullable=False)
    total_in_process    = Column(DECIMAL(19, 4), server_default="0.0000", nullable=False)
    last_payment_date   = Column(Date, nullable=True)
    last_payment_amount = Column(DECIMAL(19, 4), server_default="0.0000", nullable=False)

    updated_at = Column(DateTime, onupdate=func.now(), nullable=True)