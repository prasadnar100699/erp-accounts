# backend/app/api/v1/agent_payments.py
from typing import Optional
import os

from fastapi import APIRouter, Depends, Body, HTTPException
from sqlalchemy.orm import Session
from fastapi.responses import FileResponse

from fastapi import UploadFile, File, Form
from datetime import datetime
from app.db.session import get_db
from app.db.purchase_db_session import get_purchase_db

from app.services.agent_payment_service import AgentPaymentService
from app.models.ap.agent_payment import AgentPayment

router = APIRouter(
    prefix="/agent-payments",
    tags=["Agent Payments"]
)


@router.get("/accounting-preview")
def get_accounting_preview(db: Session = Depends(get_db)):
    return AgentPaymentService.get_accounting_preview(db=db)


@router.post("/create-voucher")
def create_payment_voucher(
    payload: dict = Body(...),
    db: Session = Depends(get_db),
    purchase_db: Session = Depends(get_purchase_db),
):
    return AgentPaymentService.create_payment(
        db=db,
        purchase_db=purchase_db,
        payment_waiting_id=payload["payment_waiting_id"],
        payment_mode=payload["payment_mode"],
        ledger_account_id=payload["ledger_account_id"],
        reference_no=payload.get("reference_no"),
        narration=payload.get("narration"),
        fiscal_period_id=payload.get("fiscal_period_id"),
        created_by=payload.get("created_by", 1),
    )


@router.get("/")
def get_payments(
    payment_waiting_id: Optional[int] = None,
    db: Session = Depends(get_db)
):
    query = db.query(AgentPayment)

    if payment_waiting_id:
        query = query.filter(
            AgentPayment.payment_waiting_id == payment_waiting_id
        )

    return query.all()


@router.get("/{payment_id}")
def get_payment(payment_id: int, db: Session = Depends(get_db)):
    return AgentPaymentService.get_payment(db=db, payment_id=payment_id)


@router.get("/check/{payment_waiting_id}")
def check_payment_exists(payment_waiting_id: int, db: Session = Depends(get_db)):
    payment = db.query(AgentPayment).filter(
        AgentPayment.payment_waiting_id == payment_waiting_id
    ).first()

    return {
        "exists": payment is not None,
        "payment_id": payment.id if payment else None
    }


@router.get("/{payment_id}/pdf")
def download_payment_voucher_pdf(
    payment_id: int,
    db: Session = Depends(get_db)
):
    try:
        return AgentPaymentService.generate_payment_voucher_pdf(
            db=db,
            payment_id=payment_id
        )
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Unexpected error: {str(e)}")


# ==================== BANK SLIP ENDPOINTS ====================

from fastapi import HTTPException

@router.get("/{payment_id}/bank-slip")
def download_bank_slip(
    payment_id: int,
    db: Session = Depends(get_db)
):
    try:
        return AgentPaymentService.download_bank_slip(
            payment_id=payment_id,
            db=db
        )

    except HTTPException:
        raise

    except ValueError as e:
        raise HTTPException(
            status_code=404,
            detail=str(e)
        )

    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=str(e)
        )


@router.post("/{payment_id}/generate-bank-slip")
def generate_bank_slip(
    payment_id: int,
    db: Session = Depends(get_db)
):
    """Generate bank slip for international payment"""
    try:
        return AgentPaymentService.generate_bank_slip(
            payment_id=payment_id,
            user_id=1,  # TODO: Replace with real user from auth
            db=db
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/{payment_id}/confirm-payment")
def confirm_payment(
    payment_id: int,
    utr_no: str = Form(...),
    transaction_no: str = Form(...),
    transaction_date: str = Form(...),
    remarks: str = Form(""),
    payment_proof: UploadFile = File(...),
    db: Session = Depends(get_db),
    purchase_db: Session = Depends(get_purchase_db)
):
    return AgentPaymentService.confirm_payment(
        db=db,
        purchase_db=purchase_db,
        payment_id=payment_id,
        utr_no=utr_no,
        transaction_no=transaction_no,
        transaction_date=transaction_date,
        remarks=remarks,
        payment_proof=payment_proof,
        user_id=1
    )