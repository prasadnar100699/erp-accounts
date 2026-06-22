from pydantic import BaseModel
from typing import Optional

class ChartOfAccountRef(BaseModel):
    """Reference to a Chart of Accounts entry"""
    id: int
    code: str
    name: str
    
    class Config:
        from_attributes = True

class PaymentModeResponse(BaseModel):
    """Response schema for payment modes with ledger account mapping"""
    id: int
    name: str
    description: Optional[str] = None
    ledger_account_id: Optional[int] = None
    ledger_account: Optional[ChartOfAccountRef] = None
    is_active: bool
    
    class Config:
        from_attributes = True

class PaymentModeCreate(BaseModel):
    """Schema for creating new payment modes"""
    name: str
    description: Optional[str] = None

class PaymentModeLedgerUpdate(BaseModel):
    """Schema for updating payment mode ledger mapping"""
    ledger_account_id: int
