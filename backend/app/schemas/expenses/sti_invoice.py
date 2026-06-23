from pydantic import BaseModel
from typing import Optional, Dict, Any
from datetime import datetime


class STIInvoiceResponse(BaseModel):
    sti_invoice_id: int
    sti_inv_no: Optional[str] = None
    sales_inv_id: Optional[int] = None
    sales_inv_no: Optional[str] = None
    client_id: Optional[int] = None
    client_name: Optional[str] = None
    commission_amt: float = 0.0
    commission_per: float = 0.0
    payment_date: Optional[datetime] = None
    collection_period: Optional[str] = None
    approval_status: Optional[str] = None
    payment_status: Optional[str] = None

    class Config:
        from_attributes = True


class STIInvoiceDetailResponse(BaseModel):
    sti_invoice: Dict[str, Any]
    client: Dict[str, Any]
    sales_invoice: Dict[str, Any]


class STIAccountingPreviewResponse(BaseModel):
    sti_invoice_id: int
    sti_inv_no: Optional[str]
    client_name: Optional[str]
    commission_amount: float
    suggested_entries: list[Dict[str, Any]]
    total_debit: float
    total_credit: float
    is_balanced: bool