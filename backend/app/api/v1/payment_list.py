from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from sqlalchemy import text
from app.db.purchase_db_session import get_purchase_db
from app.schemas.accounting.payment_waiting_invoices import PaymentWaitingInvoiceResponse

from pydantic import BaseModel


class SupplierResponse(BaseModel):
    supplier_key: int
    supplier_name: str | None = None

router = APIRouter()

@router.get("/payment_waiting_list", response_model=list[PaymentWaitingInvoiceResponse])
def list_commercial_invoices(db: Session = Depends(get_purchase_db)):
    """
    Fetch invoices from payment_waiting_list table.
    Joins with supplier_master to get supplier names using raw SQL.
    Filters out deleted invoices.
    """
    sql = text("""
        SELECT 
            pwl.payment_waiting_id,
            pwl.invoice_number,
            pwl.invoice_date,
            pwl.supplier_key,
            COALESCE(sm.supplier_name, '') as supplier_name,
            pwl.status,
            pwl.total_amount,
            0 as tax_amount,
            pwl.total_amount as gross_amount,
            pwl.amount_need_to_pay,
            pwl.partial_paid_amount,
            pwl.credit_amount,
            pwl.payment_terms,
            pwl.against_type,
            pwl.remark
        FROM payment_waiting_list pwl
        LEFT JOIN supplier_master sm ON pwl.supplier_key = sm.supplier_key
        WHERE (pwl.deleted = 0 OR pwl.deleted IS NULL)
        ORDER BY pwl.invoice_date DESC
    """)
    
    result = db.execute(sql)
    invoices = []
    for row in result:
        d = dict(row._mapping)
        # Convert date fields to ISO string for Pydantic validation
        if d.get("invoice_date") and hasattr(d["invoice_date"], "isoformat"):
            d["invoice_date"] = d["invoice_date"].isoformat()
        
        # Map payment_waiting_id to commercial_invoice_key for frontend compatibility
        d["commercial_invoice_key"] = d.pop("payment_waiting_id")
        
        invoices.append(d)
    
    return invoices


@router.get("/suppliers", response_model=list[SupplierResponse])
def list_suppliers(db: Session = Depends(get_purchase_db)):
    """
    Return active suppliers from supplier_master table.
    """
    sql = text("""
        SELECT 
            supplier_key,
            supplier_name
        FROM supplier_master
        WHERE (is_delete = 0 OR is_delete IS NULL)
        ORDER BY supplier_name ASC
    """)

    result = db.execute(sql)
    suppliers = []
    for row in result:
        d = dict(row._mapping)
        suppliers.append(d)

    return suppliers
