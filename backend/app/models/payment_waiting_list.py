from sqlalchemy import Column, Integer, String, DateTime, Numeric, Boolean, BigInteger
from app.db.base import Base

class PaymentWaitingList(Base):
    """
    Payment Waiting List Model
    
    This model represents invoices awaiting payment processing.
    
    CRITICAL DESIGN RULE: payment_status is the single source of truth for invoice readiness.
    - payment_status MUST NEVER be NULL.
    - payment_status MUST be explicitly set when records are created or updated.
    - Backend (NOT frontend) owns all logic to determine and update payment_status.
    
    Payment Status Lifecycle:
    1. FETCHED - Invoice fetched, initial state
    2. READY_FOR_PAYMENT - Invoice is ready for payment processing (default for new invoices)
    3. PAYMENT_CREATED - Payment has been initiated
    4. BANK_SLIP_GENERATED - Bank slip/wire instruction created
    5. AWAITING_SWIFT - Waiting for SWIFT transmission
    6. PAYMENT_SUCCESS - Payment executed successfully
    7. PAYMENT_FAILED - Payment failed, awaiting retry
    8. ON_HOLD - Payment temporarily on hold (future use)
    
    Frontend must NEVER assume readiness based on other fields. It must ONLY check
    the payment_status field to determine what actions are available.
    """
    __tablename__ = "payment_waiting_list"

    payment_waiting_id = Column(BigInteger, primary_key=True, autoincrement=True)
    against_type = Column(String(50), nullable=True)
    amount_need_to_pay = Column(Numeric(19, 4), nullable=True)
    bank_key = Column(BigInteger, nullable=True)
    can_hold = Column(Boolean, default=False)
    company_key = Column(BigInteger, nullable=True)
    created_at = Column(DateTime, nullable=True)
    credit_amount = Column(Numeric(19, 4), nullable=True)
    deleted = Column(Boolean, default=False)
    invoice_date = Column(DateTime, nullable=True)
    invoice_number = Column(String(255), nullable=True)
    license_number = Column(String(255), nullable=True)
    order_for = Column(String(255), nullable=True)
    partial_paid_amount = Column(Numeric(19, 4), nullable=True)
    payment_terms = Column(String(255), nullable=True)
    remark = Column(String(255), nullable=True)
    status = Column(String(50), nullable=True)
    supplier_key = Column(BigInteger, nullable=True)
    swift_copy_id = Column(BigInteger, nullable=True)
    total_amount = Column(Numeric(19, 4), nullable=True)
    updated_at = Column(DateTime, nullable=True)
    user_id = Column(BigInteger, nullable=True)
    
    # CRITICAL: Payment status tracking field.
    # MUST be set explicitly for EVERY record. MUST NEVER be NULL.
    # Backend owns all logic to transition between states.
    # Frontend acts ONLY based on this field's value.
    payment_status = Column(
        String(50),
        nullable=False,
        default='READY_FOR_PAYMENT',
        doc="""
        Payment status: FETCHED, READY_FOR_PAYMENT, PAYMENT_CREATED, 
        BANK_SLIP_GENERATED, AWAITING_SWIFT, PAYMENT_SUCCESS, 
        PAYMENT_FAILED, ON_HOLD.
        This field controls the AP payment workflow. MUST NOT be NULL.
        """
    )
    forwarding_agent_key = Column(BigInteger, nullable=True)
