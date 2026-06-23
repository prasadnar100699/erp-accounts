# app/schemas/accounting/general_ledger.py
from pydantic import BaseModel
from datetime import datetime
from decimal import Decimal
from typing import Optional


from typing import List

class GeneralLedgerEntry(BaseModel):
    posting_date: Optional[datetime]
    particulars: Optional[str]
    voucher_type: Optional[str]
    voucher_no: Optional[str]
    narration: Optional[str]
    debit: float
    credit: float
    balance: float
    journal_id: Optional[int] = None
    # Optionals for backward compatibility (can be removed if not needed)
    id: Optional[int] = None
    reference_type: Optional[str] = None
    posted_by_username: Optional[str] = None
    source_link: Optional[str] = None

    class Config:
        from_attributes = True

class GeneralLedgerSummary(BaseModel):
    total_debit: Decimal
    total_credit: Decimal
    opening_balance: Decimal
    closing_balance: Decimal

class GeneralLedgerResponse(BaseModel):
    account_id: Optional[int] = None
    account_code: str
    account_name: str
    currency: Optional[str]
    account_type: str
    normal_balance: Optional[str] = None  # DEBIT or CREDIT
    opening_balance: float
    closing_balance: float
    total_count: int
    entries: List[GeneralLedgerEntry]
    summary: GeneralLedgerSummary