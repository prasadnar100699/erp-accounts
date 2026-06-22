# backend/app/schemas/accounting/post_event.py
"""
Pydantic schemas for event-driven posting.

These schemas validate the event payload for the unified POST /accounting/post-event endpoint.
"""

from pydantic import BaseModel, Field, validator
from typing import Optional, Dict, Any
from decimal import Decimal
from datetime import datetime
from app.schemas.accounting.chart_of_accounts import COAResponse


class PostEventRequest(BaseModel):
    """Request schema for posting an accounting event."""
    
    event_type: str = Field(
        ...,
        min_length=1,
        max_length=50,
        description="Event code from accounting_event table (e.g., SALES_INVOICE)"
    )
    
    reference_id: int = Field(
        ...,
        gt=0,
        description="ID of source document"
    )
    
    reference_number: str = Field(
        ...,
        min_length=1,
        max_length=100,
        description="Number of source document (e.g., INV-001, PO-123)"
    )
    
    company_id: Optional[int] = Field(
        None,
        description="Company dimension for multi-company ERP"
    )
    
    branch_id: Optional[int] = Field(
        None,
        description="Branch dimension for multi-branch accounting"
    )
    
    currency: str = Field(
        "INR",
        min_length=3,
        max_length=3,
        description="ISO 4217 currency code"
    )
    
    exchange_rate: Decimal = Field(
        Decimal("1"),
        ge=Decimal("0.000001"),
        description="Exchange rate if different from base currency"
    )
    
    amount: Decimal = Field(
        ...,
        ge=Decimal("0"),
        description="Primary transaction amount"
    )
    
    description: Optional[str] = Field(
        None,
        max_length=500,
        description="Journal entry description"
    )
    
    event_data: Optional[Dict[str, Any]] = Field(
        None,
        description="Additional event data (e.g., tax_amount, client_id, supplier_id)"
    )
    
    auto_post: bool = Field(
        True,
        description="If True, immediately post to general ledger"
    )
    
    @validator("event_type")
    @classmethod
    def validate_event_type(cls, v: str) -> str:
        """Normalize event type to uppercase."""
        return v.upper().strip()
    
    @validator("currency")
    @classmethod
    def validate_currency(cls, v: str) -> str:
        """Normalize currency to uppercase."""
        return v.upper()
    
    @validator("exchange_rate")
    @classmethod
    def validate_exchange_rate(cls, v: Decimal) -> Decimal:
        """Ensure exchange rate is positive."""
        if v <= 0:
            raise ValueError("Exchange rate must be > 0")
        return v
    
    class Config:
        json_schema_extra = {
            "example": {
                "event_type": "SALES_INVOICE",
                "reference_id": 101,
                "reference_number": "INV-001",
                "company_id": 1,
                "branch_id": 1,
                "currency": "INR",
                "exchange_rate": 1.0,
                "amount": 10000,
                "description": "Sales to John Doe",
                "event_data": {
                    "client_id": 5,
                    "tax_amount": 1800,
                    "net_amount": 8200
                },
                "auto_post": True
            }
        }


class PostEventResponse(BaseModel):
    """Response schema for event posting."""
    
    status: str = Field(..., description="Status: created, created_and_posted, skipped, or error")
    journal_id: Optional[int] = Field(None, description="Created journal entry ID")
    line_count: Optional[int] = Field(None, description="Number of journal lines")
    gl_count: Optional[int] = Field(None, description="Number of GL entries if posted")
    posted_at: Optional[datetime] = Field(None, description="When journal was posted")
    error: Optional[str] = Field(None, description="Error message if status is error")
    reason: Optional[str] = Field(None, description="Reason if skipped (e.g., duplicate)")
    is_posted: Optional[bool] = Field(None, description="Whether journal is posted")


class AccountingEventResponse(BaseModel):
    """Response schema for accounting event."""
    
    id: int
    event_code: str
    event_name: str
    description: Optional[str]
    is_active: bool
    created_at: Optional[datetime]
    updated_at: Optional[datetime]
    
    class Config:
        from_attributes = True


class AccountingEventMappingLineResponse(BaseModel):
    """Response for event mapping line."""
    
    id: int
    event_id: int
    account_id: Optional[int] = None  # nullable for dynamic mappings
    entry_type: str  # DEBIT or CREDIT
    sequence: int
    source_field: Optional[str] = None
    is_dynamic: bool = False
    dynamic_source: Optional[str] = None
    description: Optional[str] = None
    fixed_amount: Optional[float] = None
    amount_modifier: Optional[str] = None
    is_active: bool = True
    account: Optional[COAResponse] = None
    created_at: Optional[datetime] = None
    
    class Config:
        from_attributes = True


class AccountingEventDetailedResponse(AccountingEventResponse):
    """Event with all mapping lines."""
    
    mapping_lines: Optional[list[AccountingEventMappingLineResponse]] = None


# ─────────────────────────────────────────────────────────────────────
# Event Creation/Update Schemas
# ─────────────────────────────────────────────────────────────────────

class AccountingEventCreate(BaseModel):
    """Create a new accounting event."""
    
    event_code: str = Field(..., min_length=1, max_length=50)
    event_name: str = Field(..., min_length=1, max_length=100)
    description: Optional[str] = Field(None, max_length=500)
    is_active: bool = Field(True)
    
    @validator("event_code")
    @classmethod
    def validate_event_code(cls, v: str) -> str:
        """Normalize to uppercase."""
        return v.upper().strip()


class AccountingEventUpdate(BaseModel):
    """Update an accounting event."""
    
    event_name: Optional[str] = Field(None, max_length=100)
    description: Optional[str] = Field(None, max_length=500)
    is_active: Optional[bool] = Field(None)


class AccountingEventMappingLineCreate(BaseModel):
    """Create an event mapping line."""
    
    event_id: int = Field(..., gt=0)
    account_id: int = Field(..., gt=0)
    entry_type: str = Field(..., description="DEBIT or CREDIT")
    sequence: int = Field(default=1, ge=1)
    source_field: Optional[str] = Field(None, max_length=50)
    
    @validator("entry_type")
    @classmethod
    def validate_entry_type(cls, v: str) -> str:
        """Validate debit or credit."""
        v = v.upper().strip()
        if v not in ["DEBIT", "CREDIT"]:
            raise ValueError("entry_type must be DEBIT or CREDIT")
        return v


class AccountingEventMappingLineUpdate(BaseModel):
    """Update an event mapping line."""
    
    account_id: Optional[int] = Field(None, gt=0)
    entry_type: Optional[str] = Field(None, description="DEBIT or CREDIT")
    sequence: Optional[int] = Field(None, ge=1)
    source_field: Optional[str] = Field(None, max_length=50)
    
    @validator("entry_type")
    @classmethod
    def validate_entry_type(cls, v: Optional[str]) -> Optional[str]:
        """Validate debit or credit if provided."""
        if v:
            v = v.upper().strip()
            if v not in ["DEBIT", "CREDIT"]:
                raise ValueError("entry_type must be DEBIT or CREDIT")
        return v
