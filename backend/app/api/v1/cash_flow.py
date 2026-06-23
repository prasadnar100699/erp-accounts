# backend/app/api/v1/cash_flow.py
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from datetime import date

from app.db.session import get_db
from app.services.cash_flow_service import CashFlowService
from app.schemas.cash_flow import CashFlowResponse   # Better to import schema separately

router = APIRouter(
    prefix="/cash-flow",
    tags=["Cash Flow"],
)


@router.get("/test")
def test_cash_flow_router():
    return {"message": "✅ Cash Flow router is WORKING!"}


@router.get("/", response_model=CashFlowResponse)
def get_cash_flow(
    from_date: date,
    to_date: date,
    company_id: int,
    db: Session = Depends(get_db),
):
    service = CashFlowService(db)
    return service.generate_cash_flow(
        company_id=company_id,
        from_date=from_date,
        to_date=to_date,
    )