# app/schemas/accounting/general_ledger.py
from pydantic import BaseModel
from datetime import datetime
from decimal import Decimal
from typing import Optional

class GeneralLedgerEntryBase(BaseModel):
    posting_date: datetime
    reference_number: str
    description: Optional[str] = None
    debit: Decimal
    credit: Decimal
    balance: Decimal  # running balance

class GeneralLedgerEntryOut(GeneralLedgerEntryBase):
    id: int
    reference_type: str
    posted_by_username: str
    source_link: str  # e.g., /sales-invoices/INV-001

    class Config:
        from_attributes = True

class GeneralLedgerSummary(BaseModel):
    total_debit: Decimal
    total_credit: Decimal
    opening_balance: Decimal
    closing_balance: Decimal

class GeneralLedgerResponse(BaseModel):
    account_code: str
    account_name: str
    currency: str
    account_type: str
    entries: list[GeneralLedgerEntryOut]
    summary: GeneralLedgerSummary