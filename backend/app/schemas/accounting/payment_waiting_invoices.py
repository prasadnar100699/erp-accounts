from pydantic import BaseModel
from datetime import date
from decimal import Decimal
from typing import Optional


class PaymentWaitingInvoiceResponse(BaseModel):
    commercial_invoice_key: int
    invoice_number: Optional[str] = None
    invoice_date: Optional[str] = None
    supplier_name: Optional[str] = None
    status: Optional[str] = None
    total_amount: Optional[Decimal] = None
    tax_amount: Optional[Decimal] = None
    gross_amount: Optional[Decimal] = None
    amount_need_to_pay: Optional[Decimal] = None
    partial_paid_amount: Optional[Decimal] = None
    credit_amount: Optional[Decimal] = None
    payment_terms: Optional[str] = None
    against_type: Optional[str] = None
    remark: Optional[str] = None

    class Config:
        from_attributes = True
