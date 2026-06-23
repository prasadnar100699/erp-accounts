# app/schemas/ap/supplier.py
from pydantic import BaseModel, Field
from typing import Optional, List


class SupplierResponse(BaseModel):
    id: str
    name: str
    contact: Optional[str] = None
    currency: str
    outstanding: float = 0.0
    open_bills: int = 0
    last_activity: Optional[str] = None
    supplier_category: str = Field("Domestic", description="Supplier category")


class SupplierDetailResponse(BaseModel):
    id: str
    name: str
    contact: str
    currency: str
    supplier_code: str
    address: Optional[str] = None
    tax_number: Optional[str] = None
    credit_days: int = 0
    credit_limit: float = 0.0
    supplier_category: Optional[str] = None

    class Config:
        from_attributes = True
        populate_by_name = True


class SupplierWithInvoicesResponse(BaseModel):
    supplier: SupplierDetailResponse
    invoices: List[dict]

    class Config:
        from_attributes = True