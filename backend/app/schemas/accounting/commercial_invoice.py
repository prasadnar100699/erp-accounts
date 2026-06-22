from pydantic import BaseModel
from typing import Optional

class CommercialInvoiceResponse(BaseModel):
    commercial_invoice_key: int
    invoice_number: str
    invoice_date: Optional[str]
    supplier_key: int
    supplier_name: str
    status: Optional[int]
    pending_by: Optional[str]
    total_amount: Optional[float]
    tax_amount: Optional[float]
    gross_amount: Optional[float]
    shipment_status: Optional[str]

    class Config:
        orm_mode = True
