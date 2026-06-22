# app/schemas/ar/sales_invoice.py
from pydantic import BaseModel, computed_field
from datetime import date, datetime
from decimal import Decimal
from typing import Optional

class SalesInvoiceBase(BaseModel):
    customer_id: int
    invoice_number: str
    invoice_date: date
    due_date: date
    currency: str
    total_amount: Decimal
    tax_amount: Optional[Decimal] = Decimal("0.00")
    exchange_rate: Optional[Decimal] = Decimal("1.000000")
    base_amount: Decimal
    status: str
    description: Optional[str] = None

class SalesInvoiceCreate(SalesInvoiceBase):
    pass

class SalesInvoiceResponse(SalesInvoiceBase):
    id: int
    journal_entry_id: Optional[int] = None
    created_at: datetime  # Changed to datetime
    updated_at: datetime  # Changed to datetime

    class Config:
        from_attributes = True

    @computed_field
    @property
    def number(self) -> str:
        return self.invoice_number
    
    @computed_field
    @property
    def date(self) -> str:
        return self.invoice_date.isoformat()
    
    @computed_field
    @property
    def entity(self) -> int:
        return self.customer_id
    
    @computed_field
    @property
    def amount(self) -> float:
        return float(self.total_amount)
    
    @computed_field
    @property
    def fxRate(self) -> float:
        return float(self.exchange_rate)
    
    @computed_field
    @property
    def amountBase(self) -> float:
        return float(self.base_amount)