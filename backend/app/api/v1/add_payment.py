from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.db.purchase_db_session import get_purchase_db
from app.models.integration.payment_waiting_invoices import PaymentWaitingInvoice
from app.models.integration.supplier import ExternalSupplier
from pydantic import BaseModel

router = APIRouter(prefix="/ap/add-payment", tags=["add-payment"])

class AddPaymentRequest(BaseModel):
    supplier_key: int
    invoice_number: str
    amount: float
    remark: str = ""

@router.post("/")
def add_payment(req: AddPaymentRequest, db: Session = Depends(get_purchase_db)):
    # Validate supplier
    supplier = db.query(ExternalSupplier).filter(ExternalSupplier.supplier_key == req.supplier_key).first()
    if not supplier:
        raise HTTPException(status_code=404, detail="Supplier not found")
    # Validate invoice
    invoice = db.query(PaymentWaitingInvoice).filter(PaymentWaitingInvoice.invoice_number == req.invoice_number, PaymentWaitingInvoice.supplier_key == req.supplier_key).first()
    if not invoice:
        raise HTTPException(status_code=404, detail="Invoice not found")
    if req.amount <= 0 or req.amount > float(invoice.amount_need_to_pay or 0):
        raise HTTPException(status_code=400, detail="Invalid payment amount")
    # Update invoice (simulate payment)
    invoice.partial_paid_amount = (invoice.partial_paid_amount or 0) + req.amount
    invoice.amount_need_to_pay = float(invoice.amount_need_to_pay or 0) - req.amount
    db.commit()
    return {"success": True, "message": "Payment added successfully"}
