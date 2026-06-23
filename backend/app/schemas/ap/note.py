# backend/app/schemas/ap/note.py

from pydantic import BaseModel, Field
from typing import List, Optional
from decimal import Decimal
from datetime import date, datetime
from enum import Enum as PyEnum


# ───────────────────────────────────────────────
# ENUMS
# ───────────────────────────────────────────────

class APNoteType(str, PyEnum):
    CREDIT = "CREDIT"
    DEBIT = "DEBIT"


class APNoteMode(str, PyEnum):
    FINANCIAL = "FINANCIAL"
    INVENTORY = "INVENTORY"


class APNoteReferenceType(str, PyEnum):
    INVOICE = "INVOICE"
    ON_ACCOUNT = "ON_ACCOUNT"


class APNoteStatus(str, PyEnum):
    DRAFT = "DRAFT"
    POSTED = "POSTED"
    CANCELLED = "CANCELLED"


# ───────────────────────────────────────────────
# ITEM SCHEMAS
# ───────────────────────────────────────────────

class APNoteItemCreate(BaseModel):
    item_id: int

    quantity: Decimal = Field(..., gt=0)

    rate: Decimal = Field(..., ge=0)

    amount: Decimal

    invoice_item_id: Optional[int] = None

    # Calculated fields
    unit_price: Optional[Decimal] = None
    tax_per: Optional[Decimal] = None
    tax_amount: Optional[Decimal] = None
    net_amount: Optional[Decimal] = None

    class Config:
        from_attributes = True


class APNoteItemResponse(BaseModel):
    item_id: int

    quantity: Decimal

    rate: Decimal

    amount: Decimal

    invoice_item_id: Optional[int] = None

    # Calculated fields
    unit_price: Optional[Decimal] = None
    tax_per: Optional[Decimal] = None
    tax_amount: Optional[Decimal] = None
    net_amount: Optional[Decimal] = None

    class Config:
        from_attributes = True


# ───────────────────────────────────────────────
# ADJUSTMENT SCHEMAS
# ───────────────────────────────────────────────

class APNoteAdjustmentCreate(BaseModel):
    invoice_id: int

    adjusted_amount: Decimal = Field(..., gt=0)

    class Config:
        from_attributes = True


class APNoteAdjustmentResponse(BaseModel):
    id: int

    invoice_id: int

    adjusted_amount: Decimal

    created_at: Optional[datetime] = None

    class Config:
        from_attributes = True


# ───────────────────────────────────────────────
# CREATE NOTE REQUEST
# ───────────────────────────────────────────────

class APNoteCreate(BaseModel):

    # Basic Information
    note_type: APNoteType

    transaction_mode: APNoteMode

    company_key: int

    fiscal_period_id: Optional[int] = None

    supplier_id: int

    # Reference
    reference_type: APNoteReferenceType

    reference_invoice_id: Optional[int] = None

    # Description / Bank
    description: Optional[str] = None

    bank_key: Optional[int] = None

    remarks: Optional[str] = None

    # Status
    status: Optional[APNoteStatus] = APNoteStatus.DRAFT

    # Amounts
    amount: Decimal

    tax_amount: Decimal = Field(
        default=Decimal("0.00")
    )

    total_amount: Decimal

    # FX + Tax
    currency: str = "INR"

    fx_rate: Optional[Decimal] = Field(
        default=Decimal("1.0")
    )

    base_amount: Decimal

    tax_code_id: Optional[int] = None

    # Dates
    document_date: date

    posting_date: Optional[date] = None

    # Relationships
    adjustments: List[APNoteAdjustmentCreate] = []

    items: List[APNoteItemCreate] = []

    class Config:
        from_attributes = True
        use_enum_values = True


# ───────────────────────────────────────────────
# NOTE RESPONSE
# ───────────────────────────────────────────────

class APNoteResponse(BaseModel):

    # Basic Information
    id: int

    company_key: int

    fiscal_period_id: Optional[int] = None

    note_type: str

    transaction_mode: str

    supplier_id: int

    # Reference
    reference_type: str

    reference_invoice_id: Optional[int] = None

    # Description / Bank
    description: Optional[str] = None

    bank_key: Optional[int] = None

    remarks: Optional[str] = None

    # Status
    status: str

    # Amounts
    amount: Decimal

    tax_amount: Decimal

    total_amount: Decimal

    # FX + Tax
    currency: str

    fx_rate: Optional[Decimal] = None

    base_amount: Decimal

    tax_code_id: Optional[int] = None

    # Dates
    document_date: date

    posting_date: Optional[date] = None

    # Audit
    created_at: datetime

    created_by: Optional[int] = None

    updated_at: Optional[datetime] = None

    updated_by: Optional[int] = None

    # Relationships
    adjustments: List[APNoteAdjustmentResponse] = []

    items: List[APNoteItemResponse] = []

    class Config:
        from_attributes = True
        use_enum_values = True