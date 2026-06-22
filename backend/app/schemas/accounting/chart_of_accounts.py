# backend/app/schemas/accounting/chart_of_accounts.py
from pydantic import BaseModel
from typing import Optional, List
class COABase(BaseModel):
    code: Optional[str] = None
    name: str
    description: Optional[str] = None
    account_type: str
    is_group: bool = False
    currency: Optional[str] = None
    parent_id: Optional[int] = None
class COACreate(COABase):
    pass
class COAUpdate(COABase):
    code: Optional[str] = None
    name: Optional[str] = None
    description: Optional[str] = None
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