# backend/app/api/v1/balance_sheet.py
from datetime import date

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db.session import get_db

from app.schemas.balance_sheet import (
    BalanceSheetResponse,
)

from app.services.balance_sheet_service import (
    BalanceSheetService,
)

router = APIRouter()


@router.get(
    "/",
)
def get_balance_sheet(
    from_date: date,
    to_date: date,
    company_id: int,
    db: Session = Depends(get_db),
):

    service = BalanceSheetService(db)

    return {
        "success": True,
        "data": service.get_balance_sheet(
            from_date=from_date,
            to_date=to_date,
            company_id=company_id,
        )
    }