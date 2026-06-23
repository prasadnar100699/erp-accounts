# app/schemas/ap/invoice.py
from pydantic import BaseModel, Field
from typing import Optional
from datetime import date, datetime

class CommercialInvoiceResponse(BaseModel):
    id: str = Field(..., description="Commercial invoice key")
    invoice_number: str
    invoice_date: Optional[date] = None
    supplier_key: str
    status: Optional[str] = None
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
        description="""
        Payment status: FETCHED, READY_FOR_PAYMENT,
        PAYMENT_CREATED, BANK_SLIP_GENERATED,
        AWAITING_SWIFT, PAYMENT_SUCCESS,
        PAYMENT_FAILED, ON_HOLD
        """
    )

    # Existing
    bank_name: Optional[str] = None
    bank_key: Optional[int] = None

    ledger_account_id: Optional[int] = None
    ledger_name: Optional[str] = None
    ledger_code: Optional[str] = None

    bank_mapping_exists: bool = False
    slip_template_exists: bool = False

    ap_ready: bool = False
    configuration_errors: list[str] = []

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
    supplier_category: Optional[str] = None
    
    class Config:
        from_attributes = True

class SupplierWithInvoicesResponse(BaseModel):
    supplier: SupplierDetailResponse
    invoices: list[CommercialInvoiceResponse]
    
    class Config:
        from_attributes = True
