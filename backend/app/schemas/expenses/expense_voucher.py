from pydantic import BaseModel
from datetime import date
from decimal import Decimal
from typing import Optional

class ExpenseVoucherCreate(BaseModel):
    expense_date: date
    payee_name: str
    payment_mode_id: int
    payment_account_id: int
    account_id: int                    # expense GL account
    amount: Decimal
    tax_amount: Decimal = Decimal("0.00")
    reference_number: Optional[str] = None
    bill_date: Optional[date] = None
    description: Optional[str] = None
    cost_center: Optional[str] = None
    attachment_path: Optional[str] = None

class ExpenseVoucherResponse(BaseModel):
    id: int
    voucher_number: str
    status: str
    journal_entry_id: Optional[int]
    # ... other fields