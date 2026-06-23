# backend/app/schemas/accounting/chart_of_accounts.py
from pydantic import BaseModel
from typing import Optional, List
class COABase(BaseModel):
    code: Optional[str] = None
    name: str
    description: Optional[str] = None
    account_type: str
    normal_balance: Optional[str] = None
    is_group: bool = False
    currency: Optional[str] = None
    parent_id: Optional[int] = None
    allow_posting: Optional[bool] = None
class COACreate(COABase):
    pass

class COAUpdate(BaseModel):
    code: Optional[str] = None
    name: Optional[str] = None
    description: Optional[str] = None
    account_type: Optional[str] = None
    normal_balance: Optional[str] = None
    is_group: Optional[bool] = None
    currency: Optional[str] = None
    parent_id: Optional[int] = None
    allow_posting: Optional[bool] = None
    # Allow partial updates
class COAResponse(BaseModel):
    id: int
    code: str
    name: str
    description: Optional[str] = None
    account_type: str
    is_group: bool
    currency: Optional[str] = None
    is_active: bool
    children: List['COAResponse'] = []
    class Config:
        from_attributes = True