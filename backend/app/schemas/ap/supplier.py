# app/schemas/ap/supplier.py
from pydantic import BaseModel, Field
from typing import Optional
from datetime import datetime

class SupplierResponse(BaseModel):
    id: str = Field(..., description="Supplier key from supplier_master")
    name: str = Field(..., description="Supplier name")
    contact: Optional[str] = Field(None, description="Supplier address or contact info")
    currency: str = Field(..., description="Supplier currency")
    outstanding: float = Field(default=0.0, description="Outstanding amount from purchase bills")
    open_bills: int = Field(default=0, description="Count of open/unpaid purchase bills")
    last_activity: Optional[str] = Field(None, description="Last activity timestamp")

    class Config:
        from_attributes = True
        populate_by_name = True