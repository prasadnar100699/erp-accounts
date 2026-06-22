# backend/app/schemas/accounting/events.py
"""
Schemas for accounting event APIs.

These schemas define the request/response formats for auto-journal creation
from various business events (sales, purchases, payments, expenses).
"""

from pydantic import BaseModel, Field
from datetime import date, datetime
from decimal import Decimal
from typing import Optional, List
from enum import Enum


class ReferenceTypeEnum(str, Enum):
    """Types of documents that generate journals automatically."""
    SALES_INVOICE = "SALES_INVOICE"
    PURCHASE_INVOICE = "PURCHASE_INVOICE"
    CUSTOMER_PAYMENT = "CUSTOMER_PAYMENT"
    SUPPLIER_PAYMENT = "SUPPLIER_PAYMENT"
    EXPENSE = "EXPENSE"
    MANUAL = "MANUAL"


class PaymentModeEnum(str, Enum):
    """Payment modes for customer/supplier payments."""
    CASH = "CASH"
    BANK_TRANSFER = "BANK_TRANSFER"
    CHEQUE = "CHEQUE"
    DD = "DD"
    UPI = "UPI"


# ──────────────────────────────────────────────────────────────────
# Sales Invoice Event
# ──────────────────────────────────────────────────────────────────

class SalesInvoiceEventRequest(BaseModel):
    """Event for auto-creating journal from sales invoice."""
    invoice_id: int = Field(..., description="ID of sales invoice")
    invoice_no: str = Field(..., description="Invoice number/reference")
    invoice_date: date = Field(..., description="Date of invoice")
    client_name: str = Field(..., description="Customer name")
    invoice_amount: Decimal = Field(..., description="Invoice amount (before tax)")
    tax_amount: Decimal = Field(default=Decimal("0"), description="Tax amount")
    ar_account_id: Optional[int] = Field(default=None, description="Override AR account ID")
    revenue_account_id: Optional[int] = Field(default=None, description="Override revenue account ID")
    tax_account_id: Optional[int] = Field(default=None, description="Override tax account ID")
    auto_post: bool = Field(default=True, description="Auto-post journal immediately")

    class Config:
        json_schema_extra = {
            "example": {
                "invoice_id": 101,
                "invoice_no": "INV-2026-001",
                "invoice_date": "2026-03-04",
                "client_name": "John Doe Limited",
                "invoice_amount": 10000.00,
                "tax_amount": 1800.00,
                "auto_post": True
            }
        }


# ──────────────────────────────────────────────────────────────────
# Purchase Invoice Event
# ──────────────────────────────────────────────────────────────────

class PurchaseInvoiceEventRequest(BaseModel):
    """Event for auto-creating journal from purchase invoice."""
    purchase_id: int = Field(..., description="ID of purchase invoice")
    purchase_no: str = Field(..., description="Purchase order/invoice number")
    purchase_date: date = Field(..., description="Date of purchase")
    supplier_name: str = Field(..., description="Supplier name")
    purchase_amount: Decimal = Field(..., description="Purchase amount (before tax)")
    tax_amount: Decimal = Field(default=Decimal("0"), description="Tax amount")
    expense_account_id: Optional[int] = Field(default=None, description="Override expense account ID")
    ap_account_id: Optional[int] = Field(default=None, description="Override AP account ID")
    tax_account_id: Optional[int] = Field(default=None, description="Override input tax account ID")
    auto_post: bool = Field(default=True, description="Auto-post journal immediately")

    class Config:
        json_schema_extra = {
            "example": {
                "purchase_id": 201,
                "purchase_no": "PO-2026-001",
                "purchase_date": "2026-03-04",
                "supplier_name": "ABC Supplies Ltd",
                "purchase_amount": 5000.00,
                "tax_amount": 900.00,
                "auto_post": True
            }
        }


# ──────────────────────────────────────────────────────────────────
# Customer Payment Event
# ──────────────────────────────────────────────────────────────────

class CustomerPaymentEventRequest(BaseModel):
    """Event for auto-creating journal from customer payment."""
    payment_id: int = Field(..., description="ID of payment/receipt")
    receipt_no: str = Field(..., description="Receipt number")
    payment_date: date = Field(..., description="Date of payment")
    client_name: str = Field(..., description="Customer name")
    payment_amount: Decimal = Field(..., description="Amount received")
    payment_mode: PaymentModeEnum = Field(default=PaymentModeEnum.CASH, description="Mode of payment")
    bank_account_id: Optional[int] = Field(default=None, description="Override bank account ID")
    ar_account_id: Optional[int] = Field(default=None, description="Override AR account ID")
    auto_post: bool = Field(default=True, description="Auto-post journal immediately")

    class Config:
        json_schema_extra = {
            "example": {
                "payment_id": 301,
                "receipt_no": "RCP-2026-001",
                "payment_date": "2026-03-04",
                "client_name": "John Doe Limited",
                "payment_amount": 11800.00,
                "payment_mode": "BANK_TRANSFER",
                "auto_post": True
            }
        }


# ──────────────────────────────────────────────────────────────────
# Supplier Payment Event
# ──────────────────────────────────────────────────────────────────

class SupplierPaymentEventRequest(BaseModel):
    """Event for auto-creating journal from supplier payment."""
    payment_id: int = Field(..., description="ID of payment")
    payment_no: str = Field(..., description="Payment reference number")
    payment_date: date = Field(..., description="Date of payment")
    supplier_name: str = Field(..., description="Supplier name")
    payment_amount: Decimal = Field(..., description="Amount paid")
    payment_mode: PaymentModeEnum = Field(default=PaymentModeEnum.BANK_TRANSFER, description="Mode of payment")
    bank_account_id: Optional[int] = Field(default=None, description="Override bank account ID")
    ap_account_id: Optional[int] = Field(default=None, description="Override AP account ID")
    auto_post: bool = Field(default=True, description="Auto-post journal immediately")

    class Config:
        json_schema_extra = {
            "example": {
                "payment_id": 401,
                "payment_no": "PAY-2026-001",
                "payment_date": "2026-03-04",
                "supplier_name": "ABC Supplies Ltd",
                "payment_amount": 5900.00,
                "payment_mode": "BANK_TRANSFER",
                "auto_post": True
            }
        }


# ──────────────────────────────────────────────────────────────────
# Expense Event
# ──────────────────────────────────────────────────────────────────

class ExpenseEventRequest(BaseModel):
    """Event for auto-creating journal from expense."""
    expense_id: int = Field(..., description="ID of expense")
    expense_no: str = Field(..., description="Expense reference number")
    expense_date: date = Field(..., description="Date of expense")
    description: str = Field(..., description="Expense description")
    expense_amount: Decimal = Field(..., description="Amount of expense")
    expense_account_id: Optional[int] = Field(default=None, description="Override expense account ID")
    bank_account_id: Optional[int] = Field(default=None, description="Override bank account ID")
    auto_post: bool = Field(default=True, description="Auto-post journal immediately")

    class Config:
        json_schema_extra = {
            "example": {
                "expense_id": 501,
                "expense_no": "EXP-2026-001",
                "expense_date": "2026-03-04",
                "description": "Office supplies and equipment",
                "expense_amount": 2500.00,
                "auto_post": True
            }
        }


# ──────────────────────────────────────────────────────────────────
# Response Schema
# ──────────────────────────────────────────────────────────────────

class JournalCreationResponse(BaseModel):
    """Response from journal creation API."""
    status: str = Field(..., description="Status: created, created_and_posted, skipped, etc.")
    journal_id: Optional[int] = Field(default=None, description="ID of created/existing journal")
    gl_count: Optional[int] = Field(default=None, description="Number of GL entries created")
    posted_at: Optional[datetime] = Field(default=None, description="Timestamp when posted")
    is_posted: Optional[bool] = Field(default=None, description="Whether journal is posted")
    reference: Optional[str] = Field(default=None, description="Reference number (e.g., JRN-000101)")
    reason: Optional[str] = Field(default=None, description="Reason if skipped")
    error: Optional[str] = Field(default=None, description="Error message if failed")

    class Config:
        json_schema_extra = {
            "example": {
                "status": "created_and_posted",
                "journal_id": 101,
                "gl_count": 3,
                "posted_at": "2026-03-04T10:30:00",
                "is_posted": True,
                "reference": "JRN-000101"
            }
        }
