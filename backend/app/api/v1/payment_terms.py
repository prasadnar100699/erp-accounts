from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.db.purchase_db_session import get_purchase_db
from app.models.integration.payment_terms import SupProfInv, PaymentTerms
from app.schemas.accounting.payment_terms import PaymentTermsResponse

router = APIRouter()

@router.get("/invoices/{invoice_id}/payment-terms", response_model=PaymentTermsResponse)
def get_payment_terms_for_invoice(invoice_id: int, db: Session = Depends(get_purchase_db)):
    # Fetch the invoice
    invoice = db.query(SupProfInv).filter(SupProfInv.sup_prof_inv_key == invoice_id).first()
    if not invoice:
        raise HTTPException(status_code=404, detail="Invoice not found")
    if not invoice.payment_terms:
        raise HTTPException(status_code=404, detail="No payment terms set for this invoice")
    # payment_terms may be a string of id or ids (comma separated), handle as needed
    payment_terms_id = None
    try:
        payment_terms_id = int(invoice.payment_terms)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid payment terms id format")
    payment_terms = db.query(PaymentTerms).filter(PaymentTerms.payment_terms_id == payment_terms_id).first()
    if not payment_terms:
        raise HTTPException(status_code=404, detail="Payment terms not found")
    return payment_terms
