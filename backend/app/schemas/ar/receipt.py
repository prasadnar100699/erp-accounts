"""
AR Receipt Schemas - Pydantic models for request/response validation.

Enforces strict validation and immutability rules at API boundary.
"""

from pydantic import BaseModel, Field, field_validator
from datetime import date, datetime
from decimal import Decimal
from typing import Optional
from enum import Enum


class ReceiptModeEnum(str, Enum):
    CASH = "CASH"
    BANK = "BANK"
    BANK_TRANSFER = "BANK_TRANSFER"
    UPI = "UPI"
    RTGS = "RTGS"
    NEFT = "NEFT"
    SWIFT = "SWIFT"
    LC = "LC"
    CHEQUE = "CHEQUE"
    DD = "DD"


class ReceiptStatusEnum(str, Enum):
    RECEIPT_CREATED = "RECEIPT_CREATED"
    RECEIPT_CONFIRMED = "RECEIPT_CONFIRMED"
    RECEIPT_REVERSED = "RECEIPT_REVERSED"


class InvoiceSnapshot(BaseModel):
    """Read-only snapshot of invoice for receipt context."""
    source_invoice_id: int
    invoice_no: str
    invoice_date: date
    client_id: int
    company_key: str
    invoice_amount: Decimal
    invoice_currency: str
    outstanding_amount: Decimal  # Remaining to be paid


class AllocationItem(BaseModel):
    """Single allocation line for a receipt."""
    invoice_state_id: int | None = Field(None, description="AR invoice_state_id (nullable for on-account/advance)")
    allocated_amount: Decimal = Field(..., gt=0, description="Amount allocated to this invoice or on-account")


class ReceiptCreateRequest(BaseModel):
    """
    Request to create a new receipt.
    
    Rules:
    - Receipt amount must be > 0
    - Receipt amount <= outstanding amount
    - Receipt date must be >= invoice date
    - Currency must be valid
    """
    
    # Optional invoice snapshot fields — allow receipts that span multiple invoices or on-account
    source_invoice_id: int | None = Field(None, description="Sales invoice ID from salesdb (optional)")
    invoice_no: str | None = Field(None, description="Invoice number (snapshot)")
    invoice_date: date | None = Field(None, description="Invoice date (snapshot)")
    client_id: int = Field(..., description="Client ID from salesdb")
    company_key: Optional[str] = Field(None, description="Company key")
    
    receipt_date: date = Field(..., description="Date of receipt")
    receipt_amount: Decimal = Field(..., gt=0, decimal_places=2, description="Amount received (> 0)")
    currency_code: str = Field("USD", min_length=3, max_length=3, description="ISO currency code")
    exchange_rate: Decimal = Field(Decimal("1.000000"), ge=0, decimal_places=6, description="FX rate")
    
    receipt_mode: ReceiptModeEnum = Field(..., description="Payment mode")
    bank_reference: Optional[str] = Field(None, max_length=100, description="Cheque/RTGS/etc reference")
    
    # New fields aligned with API contract
    bank_account_id: Optional[str] = Field(None, description="COA code for deposit account")
    reference_no: Optional[str] = Field(None, max_length=100, description="UTR / Cheque / Bank ref")
    remarks: Optional[str] = Field(None, max_length=500, description="Optional remarks")
    proof_file_path: Optional[str] = Field(None, description="Path to uploaded proof file (optional)")

    # Allocation lines provided at creation time. Backend will revalidate all amounts.
    allocations: Optional[list[AllocationItem]] = Field(None, description="Allocation lines (invoice_state_id + allocated_amount)")

    @field_validator("receipt_date")
    def receipt_date_not_before_invoice(cls, v, info):
        """Receipt date must be >= invoice date (when invoice date provided)."""
        inv_date = info.data.get("invoice_date")
        if inv_date is not None:
            if v < inv_date:
                raise ValueError("Receipt date must be >= invoice date")
        return v
    
    @field_validator("exchange_rate")
    def exchange_rate_positive(cls, v):
        """Exchange rate must be positive."""
        if v <= 0:
            raise ValueError("Exchange rate must be > 0")
        return v
    
    class Config:
        extra = 'forbid'
        json_schema_extra = {
            "example": {
                "source_invoice_id": 1001,
                "invoice_no": "INV-2026-0001",
                "invoice_date": "2026-01-15",
                "client_id": 5,
                "company_key": "ALCHEM-001",
                "receipt_date": "2026-02-13",
                "receipt_amount": "5000.00",
                "currency_code": "USD",
                "exchange_rate": "1.000000",
                "receipt_mode": "BANK",
                "bank_reference": "TXN-REF-12345",
                "receipt_notes": "Payment received via bank transfer"
            }
        }


class ReceiptConfirmRequest(BaseModel):
    """
    Request to confirm a receipt (Accountant action).
    
    All fields are optional — sending empty body or no body is allowed.
    Proof is no longer required at confirmation time (moved to creation).
    """
    proof_file_path: Optional[str] = Field(
        None,
        max_length=500,
        description="Path to bank slip/proof (optional)"
    )
    proof_notes: Optional[str] = Field(
        None,
        max_length=500,
        description="Notes about the proof (optional)"
    )

    class Config:
        extra = "forbid"  # ← reject unknown fields
        json_schema_extra = {
            "example": {
                "proof_file_path": "/uploads/proofs/bank_slip_2026.pdf",
                "proof_notes": "Verified by accountant"
            }
        }


class ReceiptReversalRequest(BaseModel):
    """
    Request to reverse a receipt (rare, requires approval).
    
    Rules:
    - Only confirmed receipts can be reversed
    - Reversal is permanent
    - GL reversal entry must be posted
    - Reason is mandatory for audit trail
    """
    
    receipt_id: int = Field(..., description="Receipt ID to reverse")
    reversal_reason: str = Field(..., min_length=10, max_length=500, description="Why is receipt being reversed?")
    
    class Config:
        json_schema_extra = {
            "example": {
                "receipt_id": 1,
                "reversal_reason": "Duplicate payment entry - amount already received on 2026-02-10"
            }
        }


class ReceiptResponse(BaseModel):
    """Complete receipt response - immutable snapshot."""
    
    receipt_id: int
    receipt_no: str
    
    # Invoice reference (snapshot - immutable) — optional for on-account/advance receipts
    source_invoice_id: Optional[int] = None
    invoice_no: Optional[str] = None
    invoice_date: Optional[date] = None
    
    # Client reference
    client_id: int
    company_key: str
    
    # Receipt details
    receipt_date: date
    receipt_amount: Decimal
    currency_code: str
    exchange_rate: Decimal
    base_amount: Decimal
    
    # Payment details
    receipt_mode: ReceiptModeEnum
    payment_type: str = Field(default="AGAINST_INVOICE", description="Payment type: AGAINST_INVOICE, ON_ACCOUNT, or ADVANCE")
    bank_reference: Optional[str]
    
    # Documentation
    proof_file_path: Optional[str]
    
    # Status
    receipt_status: ReceiptStatusEnum
    snapshot_locked: bool
    
    # GL Integration
    gl_journal_entry_id: Optional[int]
    gl_reversal_entry_id: Optional[int]
    
    # Audit
    created_by: str
    created_at: datetime
    confirmed_by: Optional[str]
    confirmed_at: Optional[datetime]
    reversed_by: Optional[str]
    reversed_at: Optional[datetime]
    reversal_reason: Optional[str]
    
    updated_at: Optional[datetime] = None
    
    class Config:
        from_attributes = True


class ReceiptListResponse(BaseModel):
    """Lightweight receipt response for list views."""
    
    receipt_id: int
    receipt_no: str
    invoice_no: str
    client_id: int
    receipt_date: date
    receipt_amount: Decimal
    currency_code: str
    receipt_mode: ReceiptModeEnum
    receipt_status: ReceiptStatusEnum
    created_at: datetime
    confirmed_at: Optional[datetime]
    
    class Config:
        from_attributes = True


class InvoicePaymentStatus(BaseModel):
    """
    Derived invoice payment status (computed, not stored).
    
    Rules:
    - UNPAID: SUM(receipts) = 0
    - PARTIALLY_PAID: 0 < SUM(receipts) < invoice_total
    - PAID: SUM(receipts) >= invoice_total
    """
    
    source_invoice_id: int
    invoice_no: str
    invoice_amount: Decimal
    received_amount: Decimal  # SUM of all confirmed receipts
    outstanding_amount: Decimal  # invoice_amount - received_amount
    
    # Derived status
    payment_status: str = Field(description="UNPAID | PARTIALLY_PAID | PAID")
    
    # Aging info
    days_outstanding: int
    aging_bucket: str  # 0-30 | 31-60 | 61-90 | 90+
    
    # GL reconciliation
    gl_reconciled: bool = Field(description="Does AR GL balance match?")


class ARAuditLogEntry(BaseModel):
    """AR audit trail entry."""
    
    log_id: int
    receipt_id: Optional[int]
    action: str
    entity_type: str
    entity_id: int
    old_value: Optional[str]
    new_value: Optional[str]
    change_description: Optional[str]
    performed_by: str
    performed_at: datetime
    ip_address: Optional[str]
    gl_entry_id: Optional[int]
    
    class Config:
        from_attributes = True


class ARAgingBucket(BaseModel):
    """Single aging bucket."""
    
    bucket_name: str  # "0-30", "31-60", "61-90", "90+"
    count: int
    total_amount: Decimal


class ARAging(BaseModel):
    """
    Real-time AR aging (computed on-the-fly).
    
    Do NOT store in database - compute from:
    invoice_date → today
    outstanding_amount
    """
    
    client_id: int
    client_name: str
    total_outstanding: Decimal
    currency_code: str
    
    # Aging buckets
    days_0_30: Decimal
    days_31_60: Decimal
    days_61_90: Decimal
    days_90_plus: Decimal
    
    # Summary
    buckets: list[ARAgingBucket]
    
    # Timestamp
    computed_date: date


class AllocationItem(BaseModel):
    """Single allocation line for a receipt."""
    invoice_state_id: int | None = Field(None, description="AR invoice_state_id (nullable for on-account/advance)")
    allocated_amount: Decimal = Field(..., gt=0, description="Amount allocated to this invoice or on-account")


class ReceiptAllocateRequest(BaseModel):
    """Request to allocate a confirmed receipt."""
    allocation_type: str = Field(..., description="AGAINST_INVOICE | ON_ACCOUNT | ADVANCE")
    allocations: list[AllocationItem] = Field(..., description="Allocation lines")


class ReceiptAllocationResponse(BaseModel):
    receipt_id: int
    receipt_no: str
    allocation_type: str
    total_allocated: Decimal
    created_at: datetime

    class Config:
        from_attributes = True
