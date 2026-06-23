# backend/app/schemas/expenses/agent_invoice.py

from datetime import datetime
from decimal import Decimal
from typing import List, Optional

from pydantic import BaseModel, ConfigDict


# =========================================================
# LIST RESPONSE
# =========================================================
class AgentInvoiceResponse(BaseModel):
    """
    Used for:
    GET /agent-invoices
    """

    model_config = ConfigDict(from_attributes=True)
    payment_waiting_id: int
    against_type: Optional[str] = None
    amount_need_to_pay: Optional[Decimal] = None
    company_key: Optional[int] = None
    invoice_date: Optional[datetime] = None
    invoice_number: Optional[str] = None
    # Added from commercial_invoice
    invoice_amount: Optional[Decimal] = None
    order_for: Optional[str] = None

    # Agent fields
    agent_name: Optional[str] = None

    agent_key: Optional[int] = None

    supplier_name: Optional[str] = None

    transaction_type: Optional[str] = None

    partial_paid_amount: Optional[Decimal] = None

    remark: Optional[str] = None

    status: Optional[str] = None

    total_amount: Optional[Decimal] = None

    payment_status: Optional[str] = None

    forwarding_agent_key: Optional[int] = None

    tax_amount: Optional[Decimal] = None

    currency_key: Optional[int] = None

    created_at: Optional[datetime] = None

    updated_at: Optional[datetime] = None


# =========================================================
# COMMERCIAL INVOICE ITEM RESPONSE
# =========================================================
class CommercialInvoiceItemResponse(BaseModel):

    model_config = ConfigDict(from_attributes=True)

    comm_inv_details_key: int

    product_key: int

    inv_qty: int

    unit_price: Optional[Decimal] = None

    amount: Optional[Decimal] = None

    tax_per: Optional[Decimal] = None

    tax_amount: Optional[Decimal] = None

    net_amount: Optional[Decimal] = None

    expiry_date: Optional[datetime] = None

    manufacture_date: Optional[datetime] = None


# =========================================================
# COMMERCIAL INVOICE RESPONSE
# =========================================================
class CommercialInvoiceResponse(BaseModel):

    model_config = ConfigDict(from_attributes=True)

    commercial_invoice_key: int

    invoice_number: str

    invoice_date: Optional[datetime] = None

    supplier_key: int

    total_amount: Optional[Decimal] = None

    tax_amount: Optional[Decimal] = None

    gross_amount: Optional[Decimal] = None

    shipment_status: Optional[str] = None

    payment_approval_status: Optional[str] = None

    no_of_cartons: Optional[str] = None

    no_of_pallets: Optional[str] = None

    total_weight: Optional[str] = None

    total_vol: Optional[str] = None


# =========================================================
# FORWARDING AGENT INVOICE RESPONSE
# =========================================================
class ForwardingAgentInvoiceResponse(BaseModel):

    model_config = ConfigDict(from_attributes=True)

    forwarding_agent_payment_key: int

    invoice_no: Optional[str] = None

    invoice_amt: Optional[str] = None

    description: Optional[str] = None

    payment_date: Optional[datetime] = None

    po_key: Optional[int] = None

    shipment_details_key: Optional[int] = None

    commercial_inv_key: Optional[str] = None

    supplier_keys: Optional[str] = None

    type: Optional[str] = None

    payment_status: Optional[str] = None

    entry_date: Optional[datetime] = None

    currency_key: Optional[int] = None


# =========================================================
# PAYMENT WAITING RESPONSE
# =========================================================
class PaymentWaitingResponse(BaseModel):

    model_config = ConfigDict(from_attributes=True)

    payment_waiting_id: int

    against_type: Optional[str] = None

    amount_need_to_pay: Optional[Decimal] = None

    company_key: Optional[int] = None

    invoice_date: Optional[datetime] = None

    invoice_number: Optional[str] = None

    order_for: Optional[str] = None

    agent_name: Optional[str] = None

    agent_key: Optional[int] = None

    supplier_name: Optional[str] = None

    transaction_type: Optional[str] = None

    remark: Optional[str] = None

    status: Optional[str] = None

    payment_status: Optional[str] = None

    forwarding_agent_key: Optional[int] = None

    total_amount: Optional[Decimal] = None

    tax_amount: Optional[Decimal] = None

    currency_key: Optional[int] = None

    created_at: Optional[datetime] = None

    updated_at: Optional[datetime] = None


# =========================================================
# FINAL DETAIL RESPONSE
# =========================================================
class AgentInvoiceDetailResponse(BaseModel):

    model_config = ConfigDict(from_attributes=True)

    payment_waiting: PaymentWaitingResponse

    forwarding_agent_invoice: Optional[
        ForwardingAgentInvoiceResponse
    ] = None

    commercial_invoice: Optional[
        CommercialInvoiceResponse
    ] = None

    commercial_invoice_items: List[
        CommercialInvoiceItemResponse
    ] = []