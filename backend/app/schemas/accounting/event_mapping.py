# backend/app/schemas/accounting/event_mapping.py
"""
Pydantic schemas for Accounting Event Mapping.

These schemas validate requests and responses for creating, updating,
and retrieving accounting event mappings and related configurations.
"""

from pydantic import BaseModel, Field, field_validator
from typing import Optional, List
from datetime import datetime

# Reuse your existing COA response schema for nested account details
from app.schemas.accounting.chart_of_accounts import COAResponse


class AccountingEventMappingBase(BaseModel):
    """Base schema shared by create/update/response for event mappings."""
    
    event_type: str = Field(
        ...,
        min_length=1,
        max_length=50,
        description="Business event type (e.g., SALES_INVOICE, PURCHASE_INVOICE)"
    )
    debit_account_id: int = Field(
        ...,
        gt=0,
        description="Account ID for debit side of the journal"
    )
    credit_account_id: int = Field(
        ...,
        gt=0,
        description="Account ID for credit side of the journal"
    )
    tertiary_account_id: Optional[int] = Field(
        None,
        gt=0,
        description="Optional third account for complex journals (e.g., tax, rounding)"
    )
    description: Optional[str] = Field(
        None,
        max_length=500,
        description="Human-readable description of this mapping"
    )
    is_active: bool = Field(
        True,
        description="Whether this mapping is currently active"
    )

    @field_validator("event_type", mode="before")
    @classmethod
    def normalize_event_type(cls, v: str) -> str:
        """Normalize event type to uppercase and strip whitespace."""
        if isinstance(v, str):
            return v.upper().strip()
        return v

    @field_validator("debit_account_id", "credit_account_id", "tertiary_account_id", mode="before")
    @classmethod
    def validate_account_ids(cls, v: Optional[int]) -> Optional[int]:
        """Ensure account IDs are positive integers when provided."""
        if v is not None and v <= 0:
            raise ValueError("Account ID must be a positive integer")
        return v

    @field_validator("credit_account_id", mode="after")
    @classmethod
    def validate_different_accounts(cls, v: int, info) -> int:
        """Ensure debit and credit accounts are different."""
        debit_id = info.data.get("debit_account_id")
        if debit_id is not None and v == debit_id:
            raise ValueError("Debit and credit accounts must be different")
        return v


class AccountingEventMappingCreate(AccountingEventMappingBase):
    """Schema used when creating a new event mapping."""
    pass


class AccountingEventMappingUpdate(BaseModel):
    """Schema used when updating an existing event mapping (partial updates allowed)."""
    
    event_type: Optional[str] = Field(None, min_length=1, max_length=50)
    debit_account_id: Optional[int] = Field(None, gt=0)
    credit_account_id: Optional[int] = Field(None, gt=0)
    tertiary_account_id: Optional[int] = Field(None, gt=0)
    description: Optional[str] = Field(None, max_length=500)
    is_active: Optional[bool] = None

    @field_validator("event_type", mode="before")
    @classmethod
    def normalize_event_type(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            return v.upper().strip()
        return v

    @field_validator("credit_account_id", mode="after")
    @classmethod
    def validate_different_accounts_on_update(cls, v: Optional[int], info) -> Optional[int]:
        """Only validate difference if both debit and credit are being set."""
        debit_id = info.data.get("debit_account_id")
        if v is not None and debit_id is not None and v == debit_id:
            raise ValueError("Debit and credit accounts must be different")
        return v


class AccountingEventMappingResponse(AccountingEventMappingBase):
    """Response schema when returning a single event mapping."""
    
    id: int = Field(..., description="Internal database ID")
    created_at: datetime
    updated_at: datetime
    created_by: Optional[int] = None
    updated_by: Optional[int] = None

    class Config:
        from_attributes = True
        json_encoders = {
            datetime: lambda v: v.isoformat()
        }


class AccountingEventMappingDetailedResponse(AccountingEventMappingResponse):
    """Detailed response including full account information."""
    
    debit_account: Optional[COAResponse] = Field(
        None,
        description="Full details of debit account"
    )
    credit_account: Optional[COAResponse] = Field(
        None,
        description="Full details of credit account"
    )
    tertiary_account: Optional[COAResponse] = Field(
        None,
        description="Full details of tertiary (extra) account"
    )


class EventMappingListResponse(BaseModel):
    """Paginated list of event mappings."""
    
    total: int = Field(..., description="Total number of matching records")
    page: int = Field(..., description="Current page number (1-based)")
    page_size: int = Field(..., description="Number of items per page")
    data: List[AccountingEventMappingResponse] = Field(
        ...,
        description="List of event mappings on this page"
    )


# ──────────────────────────────────────────────────────────────────────────────
# Payment Mode Ledger Mapping Schemas
# ──────────────────────────────────────────────────────────────────────────────

class PaymentModeLedgerBase(BaseModel):
    """Base shared fields for payment mode ledger mapping."""
    
    ledger_account_id: Optional[int] = Field(
        None,
        gt=0,
        description="Chart of Accounts ID linked to this payment mode"
    )

    @field_validator("ledger_account_id", mode="before")
    @classmethod
    def validate_ledger_account(cls, v: Optional[int]) -> Optional[int]:
        if v is not None and v <= 0:
            raise ValueError("Ledger account ID must be positive")
        return v


class PaymentModeLedgerCreate(PaymentModeLedgerBase):
    """Schema for creating/updating payment mode → ledger mapping."""
    pass


class PaymentModeLedgerResponse(BaseModel):
    """Response schema for payment mode with ledger mapping info."""
    
    id: int
    name: str
    description: Optional[str] = None
    ledger_account_id: Optional[int] = None
    ledger_account: Optional[COAResponse] = Field(
        None,
        description="Full chart of accounts details if mapped"
    )
    is_active: bool
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    class Config:
        from_attributes = True
        json_encoders = {
            datetime: lambda v: v.isoformat()
        }


# ──────────────────────────────────────────────────────────────────────────────
# Mapping Line Response (used in event detail)
# ──────────────────────────────────────────────────────────────────────────────

class AccountingEventMappingLineResponse(BaseModel):
    """Response schema for individual mapping lines (used in event detail)."""
    
    id: int
    event_id: int
    account_id: Optional[int] = Field(
        None,
        description="Static account ID (null if dynamic)"
    )
    entry_type: str = Field(..., pattern="^(DEBIT|CREDIT)$")
    sequence: int = Field(..., ge=1)
    source_field: Optional[str] = None
    is_dynamic: bool = False
    dynamic_source: Optional[str] = None
    description: Optional[str] = None
    fixed_amount: Optional[float] = None
    amount_modifier: Optional[str] = None
    is_active: bool = True
    created_at: Optional[datetime] = None
    
    # FIXED: Use proper nested schema instead of dict
    account: Optional[COAResponse] = Field(
        None,
        description="Full chart of accounts details if account_id is set"
    )

    class Config:
        from_attributes = True
        json_encoders = {
            datetime: lambda v: v.isoformat()
        }