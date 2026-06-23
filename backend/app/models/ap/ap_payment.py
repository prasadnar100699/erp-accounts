# backend/app/models/ap/ap_payment.py
from sqlalchemy import Column, Integer, String, Date, DateTime, DECIMAL, ForeignKey
from sqlalchemy.sql import func
from app.db.base import Base


class APPayment(Base):
    __tablename__ = "ap_payments"

    id = Column(Integer, primary_key=True, autoincrement=True)
    source_payment_waiting_id = Column(Integer, nullable=False, index=True)
    invoice_number = Column(String(50), nullable=False)
    invoice_date = Column(Date, nullable=True)
    supplier_key = Column(Integer, nullable=False, index=True)
    company_key = Column(Integer, nullable=False)

    # Core Accounting Fields
    ledger_account_id = Column(Integer, nullable=False, index=True)

    total_amount = Column(DECIMAL(19, 4), nullable=False, server_default="0.0000")
    amount_need_to_pay = Column(DECIMAL(19, 4), nullable=False, server_default="0.0000")
    partial_paid_amount = Column(DECIMAL(19, 4), nullable=False, server_default="0.0000")
    credit_amount = Column(DECIMAL(19, 4), nullable=False, server_default="0.0000")

    payment_mode = Column(String(100), nullable=True)
    remark = Column(String(500), nullable=True)

    # Instrument fields
    cheque_number = Column(String(100), nullable=True)
    cheque_date = Column(Date, nullable=True)
    dd_number = Column(String(100), nullable=True)
    dd_issue_date = Column(Date, nullable=True)
    upi_id = Column(String(100), nullable=True)
    upi_transaction_id = Column(String(100), nullable=True)
    bank_reference = Column(String(100), nullable=True)

    # Status & Documents
    payment_status = Column(String(50), nullable=False, server_default='PAYMENT_CREATED')
    slip_path = Column(String(255), nullable=True)
    swift_copy_id = Column(String(100), nullable=True)
    reference_no = Column(String(100), nullable=True)
    proof_file_path = Column(String(255), nullable=True)

    # Completion
    confirmed_by = Column(Integer, nullable=True)
    confirmed_at = Column(DateTime, nullable=True)

    # Bank fields
    bank_id = Column(Integer, nullable=True)
    bank_name = Column(String(255), nullable=True)
    bank_changed_by = Column(Integer, nullable=True)
    bank_changed_at = Column(DateTime, nullable=True)

    # NEW FIELD - This was missing
    slip_viewed_at = Column(DateTime, nullable=True)

    # Audit fields
    created_by = Column(Integer, nullable=True)
    created_at = Column(DateTime, server_default=func.now(), nullable=False)
    updated_at = Column(DateTime, onupdate=func.now(), nullable=True)
    receipt_no = Column(String(100), nullable=True, unique=True)

    against_type = Column(String(30), nullable=True)
    license_number = Column(String(100), nullable=True)
    order_for = Column(String(100), nullable=True)
    payment_terms = Column(String(50), nullable=True)
    remarks = Column(String(500), nullable=True)
    
    # Fiscal Period Reference
    fiscal_period_id = Column(Integer, ForeignKey("fiscal_periods.id"), nullable=True, index=True)