from typing import Optional
from fastapi import APIRouter, Depends, Path, HTTPException
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.db.sales_db_session import get_sales_db

from app.schemas.expenses.sti_invoice import (
    STIInvoiceResponse,
    STIInvoiceDetailResponse,
    STIAccountingPreviewResponse
)

from app.services.sti_invoice_service import (
    STIInvoiceService,
    STIExpenseAccountingService
)

router = APIRouter(prefix="/sti-invoices", tags=["STI Invoices"])


@router.get("", response_model=list[STIInvoiceResponse])
def get_sti_invoices(
    status: Optional[str] = None,
    sales_db: Session = Depends(get_sales_db)
):
    return STIInvoiceService.get_sti_invoices(sales_db=sales_db, status=status)


@router.get("/{sti_invoice_id}", response_model=STIInvoiceDetailResponse)
def get_sti_invoice_detail(
    sti_invoice_id: int = Path(..., gt=0),
    sales_db: Session = Depends(get_sales_db)
):
    result = STIInvoiceService.get_sti_invoice_detail(sales_db, sti_invoice_id)
    if not result:
        raise HTTPException(status_code=404, detail="STI Invoice not found")
    return result


@router.get("/{sti_invoice_id}/accounting-preview", response_model=STIAccountingPreviewResponse)
def get_accounting_preview(
    sti_invoice_id: int,
    db: Session = Depends(get_db),
    sales_db: Session = Depends(get_sales_db)
):
    return STIExpenseAccountingService.get_accounting_preview(db, sales_db, sti_invoice_id)