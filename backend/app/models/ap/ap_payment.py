# backend/app/models/ap/ap_payment.py
from sqlalchemy import Column, Integer, String, Date, DateTime, ForeignKey
from sqlalchemy.sql import func
from sqlalchemy.types import JSON, DECIMAL
from app.db.base import Base

class APPayment(Base):
    __tablename__ = "ap_payments"

    id = Column(Integer, primary_key=True, autoincrement=True)

    source_payment_waiting_id = Column(Integer)
    invoice_number          = Column(String(50), nullable=False)          
    invoice_date            = Column(Date)
    against_type            = Column(String(30))                          
    supplier_key            = Column(Integer)
    company_key             = Column(Integer)
    license_number          = Column(String(100))                         
    order_for               = Column(String(100))                         
    payment_terms           = Column(String(50))                          
    remark                  = Column(String(500))                         
    
    # Money fields – using DECIMAL (correct for financial amounts)
    total_amount            = Column(DECIMAL(19, 4), nullable=False, default=0)
    amount_need_to_pay      = Column(DECIMAL(19, 4), nullable=False, default=0)
    partial_paid_amount     = Column(DECIMAL(19, 4), nullable=False, default=0)
    credit_amount           = Column(DECIMAL(19, 4), nullable=False, default=0)
    
    bank_id                 = Column(Integer)
    bank_changed_by         = Column(Integer)
    bank_changed_at         = Column(DateTime)
    payment_status          = Column(String(50), nullable=False, default='PAYMENT_CREATED')  
    created_by              = Column(Integer)
    created_at              = Column(DateTime, server_default=func.now(), nullable=False)
    updated_at              = Column(DateTime, onupdate=func.now())
    slip_path               = Column(String(255))                         
    swift_copy_id           = Column(String(100))                         
    slip_viewed_at          = Column(DateTime, nullable=True)  # Added for tracking slip view/download
    
    # AP Ledger & Receipt Tracking
    receipt_no              = Column(String(100), nullable=True, unique=True)  # Unique receipt number (e.g., AP-REC-2026-0001)
    
    # Payment completion fields
    reference_no            = Column(String(100), nullable=True)          
    proof_file_path         = Column(String(255), nullable=True)          
    remarks                 = Column(String(500), nullable=True)          
    confirmed_by            = Column(Integer, nullable=True)
    confirmed_at            = Column(DateTime, nullable=True)