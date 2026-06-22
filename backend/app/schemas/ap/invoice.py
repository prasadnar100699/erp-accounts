# app/schemas/ap/invoice.py
from pydantic import BaseModel, Field
from typing import Optional
from datetime import date, datetime

class CommercialInvoiceResponse(BaseModel):
    """
    Commercial Invoice Response Schema
    
    Represents an invoice in the AP system with its payment status.
    
    CRITICAL: The payment_status field is sourced directly from the database
    and represents the single source of truth for invoice readiness.
    
    Frontend MUST check payment_status to determine which actions are available:
    - 'FETCHED', 'READY_FOR_PAYMENT': Can create payment
    - 'PAYMENT_CREATED', 'BANK_SLIP_GENERATED', 'AWAITING_SWIFT': Payment in progress
    - 'PAYMENT_SUCCESS': Payment completed
    - 'PAYMENT_FAILED': Needs retry
    - 'ON_HOLD': Action blocked
    
    No other field should be used to infer readiness.
    """
    id: str = Field(..., description="Commercial invoice key")
    invoice_number: str
    invoice_date: Optional[date] = None
    supplier_key: str
    status: Optional[int] = None
    total_amount: float = 0.0
    tax_amount: float = 0.0
    other_charges: Optional[float] = 0.0
    round_off: Optional[float] = 0.0
    pending_by: str
    linked_document: bool = False
    shipment_status: Optional[str] = None
    payment_approval_status: Optional[str] = None
    rejection_timestamp: Optional[datetime] = None
    rejection_reason: Optional[str] = None
    payment_status: Optional[str] = Field(
        default='READY_FOR_PAYMENT',
        description="""Payment status: FETCHED, READY_FOR_PAYMENT, PAYMENT_CREATED, 
        BANK_SLIP_GENERATED, AWAITING_SWIFT, PAYMENT_SUCCESS, PAYMENT_FAILED, ON_HOLD.
        Backend owns this field. Frontend acts based ONLY on this value."""
    )
    bank_name: Optional[str] = None  # <-- Add this line to include bank_name in API response
    
    class Config:
        from_attributes = True

class SupplierDetailResponse(BaseModel):
    id: str
    name: str
    contact: Optional[str] = None
    currency: str
    supplier_code: Optional[str] = None
    address: Optional[str] = None
    tax_number: Optional[str] = None
    credit_days: int = 0
    credit_limit: float = 0.0
    
    class Config:
        from_attributes = True

class SupplierWithInvoicesResponse(BaseModel):
    supplier: SupplierDetailResponse
    invoices: list[CommercialInvoiceResponse]
    
    class Config:
        from_attributes = True
