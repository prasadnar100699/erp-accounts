from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import text
from app.db.user_db_session import UserSessionLocal
from app.db.purchase_db_session import get_purchase_db
from app.schemas.ap.invoice import CommercialInvoiceResponse

from app.models.integration.commercial_invoice import ExternalCommercialInvoice
from app.models.integration.commercial_invoice_details import ExternalCommercialInvoiceDetails
from app.models.integration.supplier import ExternalSupplier
from app.models.integration.product import ExternalProduct
from app.models.payment_waiting_list import PaymentWaitingList

router = APIRouter()


# New endpoint: Get invoice details with bank_name (for popup)
@router.get("/invoice/{invoice_key}/with-bank", response_model=CommercialInvoiceResponse)
def get_invoice_with_bank(invoice_key: int, db: Session = Depends(get_purchase_db)):
    """
    Fetch invoice details from payment_waiting_list and join with bank_master to get bank_name.
    This is for the UI popup to always show the correct bank name.
    """
    # Use direct SQL join for robust result
    from app.core.config import settings
    sql = f"""
        SELECT pwl.payment_waiting_id, pwl.invoice_number, pwl.invoice_date, pwl.supplier_key, pwl.status, 
               pwl.amount_need_to_pay, pwl.credit_amount, pwl.partial_paid_amount, pwl.total_amount, pwl.remark,
               pwl.payment_status, bm.bank_name, pwl.bank_key
        FROM payment_waiting_list pwl
        LEFT JOIN {settings.USER_DB_NAME}.bank_master bm ON bm.bank_key = pwl.bank_key
        WHERE pwl.payment_waiting_id = :invoice_id
    """
    result = db.execute(text(sql), {"invoice_id": invoice_key})
    row = result.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Invoice not found")
    # Compose response for UI (no products, just summary info)
    return CommercialInvoiceResponse(
        id=str(row[0]),
        invoice_number=row[1],
        invoice_date=row[2],
        supplier_key=str(row[3]),
        status=int(row[4]) if row[4] not in (None, "") else 0,
        total_amount=float(row[7] or 0),
        tax_amount=float(row[6] or 0),
        other_charges=float(row[8] or 0),
        round_off=0.0,
        pending_by=row[9] or '',
        linked_document=False,
        shipment_status=None,
        payment_approval_status=None,
        rejection_timestamp=None,
        rejection_reason=None,
        payment_status=row[10] or "READY_FOR_PAYMENT",
        bank_name=row[11],
    )

@router.get("/invoice/{invoice_key}", response_model=CommercialInvoiceResponse)
def get_invoice_details(invoice_key: int, db: Session = Depends(get_purchase_db)):
    invoice = db.query(ExternalCommercialInvoice).filter_by(commercial_invoice_key=invoice_key).first()
    if not invoice:
        raise HTTPException(status_code=404, detail="Invoice not found")
    return invoice


@router.get("/invoice/{invoice_key}/details")
def get_invoice_full_details(invoice_key: int, db: Session = Depends(get_purchase_db)):
    # Fetch invoice from payment_waiting_list and join with bank_master for bank_name
    from app.core.config import settings
    sql = f"""
        SELECT pwl.payment_waiting_id, pwl.invoice_number, pwl.invoice_date, pwl.supplier_key, pwl.status, 
               pwl.amount_need_to_pay, pwl.credit_amount, pwl.partial_paid_amount, pwl.total_amount, pwl.remark,
               pwl.payment_status, bm.bank_name, pwl.bank_key, pwl.payment_terms, pwl.against_type, pwl.license_number, pwl.order_for, pwl.payment_status, pwl.remark
        FROM payment_waiting_list pwl
        LEFT JOIN {settings.USER_DB_NAME}.bank_master bm ON bm.bank_key = pwl.bank_key
        WHERE pwl.payment_waiting_id = :invoice_id
    """
    from sqlalchemy import text
    result = db.execute(text(sql), {"invoice_id": invoice_key})
    row = result.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Invoice not found")
    # Compose response for UI (no products, just summary info)
    # Correct mapping by SQL column order:
    # 0: payment_waiting_id
    # 1: invoice_number
    # 2: invoice_date
    # 3: supplier_key
    # 4: status
    # 5: amount_need_to_pay
    # 6: credit_amount
    # 7: partial_paid_amount
    # 8: total_amount
    # 9: remark
    # 10: payment_status
    # 11: bank_name
    # 12: bank_key
    # 13: payment_terms
    # 14: against_type
    # 15: license_number
    # 16: order_for
    # 17: payment_status (duplicate)
    # 18: remark (duplicate)
    return {
        "invoice": {
            "id": str(row[0]),
            "invoice_number": row[1],
            "invoice_date": str(row[2]),
            "status": row[4],
            "pending_by": row[9] or '',
            "linked_document": False,
            "bank_name": row[11],
            "payment_terms": row[13],
            "against_type": row[14],
            "license_number": row[15],
            "order_for": row[16],
            "payment_status": row[10],
            "remark": row[9],
        },
        "amounts": {
            "gross_amount": float(row[5] or 0),
            "credit_amount": float(row[6] or 0),
            "partial_paid_amount": float(row[7] or 0),
            "total_amount": float(row[8] or 0),
            "tax_amount": float(row[6] or 0),
            "other_charges": float(row[7] or 0),
        },
        "products": []  # No product info
    }


@router.get("/invoice/by-number/{invoice_number}")
def get_invoice_by_number(invoice_number: str, db: Session = Depends(get_purchase_db)):
    """Get invoice details by invoice number (used by frontend)
    PATCH: If not found in main invoice table, look up in payment_waiting_list (ap_payments)
    """
    # 1. Invoice details (main table)
    invoice = db.query(ExternalCommercialInvoice).filter_by(invoice_number=invoice_number).first()
    if invoice:
        # ...existing logic...
        supplier = db.query(ExternalSupplier).filter_by(supplier_key=invoice.supplier_key).first()
        details = db.query(ExternalCommercialInvoiceDetails).filter_by(commercial_invoice_key=invoice.commercial_invoice_key).all()
        if not details:
            raise HTTPException(status_code=404, detail="Invoice details not found")
        product_keys = [d.product_key for d in details if d.product_key]
        products = db.query(ExternalProduct).filter(ExternalProduct.product_key.in_(product_keys)).all() if product_keys else []
        product_map = {p.product_key: p for p in products}
        return _format_invoice_response(invoice, supplier, details, product_map)

    # 2. If not found, try payment_waiting_list (ap_payments)
    ap_payment = db.query(PaymentWaitingList).filter(PaymentWaitingList.invoice_number == invoice_number).first()
    if ap_payment:
        # Try to get supplier info if possible
        supplier = None
        if ap_payment.supplier_key:
            supplier = db.query(ExternalSupplier).filter_by(supplier_key=ap_payment.supplier_key).first()
        # Compose response in same format as _format_invoice_response
        return {
            "invoice": {
                "invoice_number": ap_payment.invoice_number,
                "invoice_date": str(ap_payment.invoice_date) if ap_payment.invoice_date else None,
                "status": ap_payment.status,
                "pending_by": None,
                "shipment_status": None,
                "linked_document": False,
            },
            "supplier": {
                "name": supplier.supplier_name if supplier else None,
                "code": supplier.supplier_code if supplier else None,
                "address": supplier.supplier_address if supplier else None,
                "tax_number": supplier.tax_number if supplier else None,
                "currency": supplier.supplier_currency if supplier else None,
                "credit_days": supplier.credit_days if supplier else None,
                "credit_limit": supplier.credit_limit if supplier else None,
            } if supplier else None,
            "amounts": {
                "total_amount": float(ap_payment.total_amount or 0),
                "tax_amount": float(ap_payment.credit_amount or 0),
                "gross_amount": float(ap_payment.total_amount or 0),
                "other_charges": float(ap_payment.partial_paid_amount or 0),
            },
            "products": [],
        }

    # 3. If not found in either, return 404
    raise HTTPException(status_code=404, detail=f"Invoice {invoice_number} not found")

