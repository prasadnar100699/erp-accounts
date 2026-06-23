# backend/app/api/v1/ap_state.py

from fastapi import APIRouter, Depends, Query
from app.api.deps import get_db
from sqlalchemy.orm import Session
from app.services.ap_state_service import APInvoiceStateService

router = APIRouter()


@router.post("/sync-ap-state")
def sync_ap_state(
    company_key: int = Query(..., description="Company Key"),
    db: Session = Depends(get_db)
):
    service = APInvoiceStateService(db)
    return service.generate_from_payment_waiting(company_key)