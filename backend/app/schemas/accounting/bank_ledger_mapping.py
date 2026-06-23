# backend/app/schemas/accounting/bank_ledger_mapping.py
from pydantic import BaseModel
from typing import Optional

class BankMappingCreate(BaseModel):
    bank_id: Optional[int] = None
    ledger_account_id: Optional[int] = None
    is_default: Optional[bool] = True
    slip_module: Optional[str] = None
    template_no: Optional[int] = None
    template_uid: Optional[str] = None

class BankMappingOut(BankMappingCreate):
    id: int

    class Config:
        orm_mode = True
