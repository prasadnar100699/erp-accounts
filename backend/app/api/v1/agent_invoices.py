# backend/app/api/v1/agent_invoices.py

from fastapi import APIRouter, Depends, Path
from sqlalchemy.orm import Session
from app.db.session import get_db
from app.db.purchase_db_session import get_purchase_db
from app.schemas.expenses.agent_invoice import AgentInvoiceResponse, AgentInvoiceDetailResponse
from app.services.agent_invoice_service import AgentInvoiceService, AgentExpenseAccountingService

router = APIRouter(
    prefix="/agent-invoices",
    tags=["Agent Invoices"]
)


@router.get(
    "",
    response_model=list[AgentInvoiceResponse],
    summary="Get Agent Invoices",
)
def get_agent_invoices(
    purchase_db: Session = Depends(get_purchase_db),   # ← inventory DB
):
    return AgentInvoiceService.get_agent_invoices(
        purchase_db=purchase_db
    )


@router.get("/{payment_waiting_id}",
    response_model=AgentInvoiceDetailResponse,
    summary="Get Agent Invoice Detail",
)
def get_agent_invoice_detail(
    payment_waiting_id: int = Path(..., gt=0),
    purchase_db: Session = Depends(get_purchase_db),   # ← inventory DB
):
    return AgentInvoiceService.get_agent_invoice_detail(
        purchase_db=purchase_db,
        payment_waiting_id=payment_waiting_id
    )


@router.get("/{payment_waiting_id}/accounting-preview")
def get_accounting_preview(
    payment_waiting_id: int,
    db: Session = Depends(get_db),
    purchase_db: Session = Depends(get_purchase_db),
):
    return AgentExpenseAccountingService.get_accounting_preview(
        db=db,
        purchase_db=purchase_db,
        payment_waiting_id=payment_waiting_id
    )


@router.post("/{payment_waiting_id}/create-voucher")
def create_accounting_voucher(
    payment_waiting_id: int,
    fiscal_period_id: int,
    user_id: int,
    db: Session = Depends(get_db),
    purchase_db: Session = Depends(get_purchase_db),
):
    return AgentExpenseAccountingService.create_invoice_voucher(
        db=db,
        purchase_db=purchase_db,
        payment_waiting_id=payment_waiting_id,
        fiscal_period_id=fiscal_period_id,
        created_by=user_id,
    )