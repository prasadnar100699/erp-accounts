from pydantic import BaseModel, Field
from typing import Optional
from datetime import date

class CustomerBase(BaseModel):
    name: str
    contact: Optional[str] = None
    currency: Optional[str] = "USD"

class CustomerCreate(CustomerBase):
    pass

class CustomerResponse(BaseModel):
    id: str
    name: str
    contact: str
    currency: str
    outstanding: float
    openInvoices: int = Field(alias="open_invoices")
    lastActivity: str = Field(alias="last_activity")

    class Config:
        from_attributes = True
        populate_by_name = True