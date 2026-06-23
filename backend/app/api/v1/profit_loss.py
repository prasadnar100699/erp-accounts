from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.api.deps import get_db
from app.services.profit_loss_service import ProfitLossService

from sqlalchemy.orm import Session
from fastapi import Depends, Query, HTTPException
from app.api.deps import get_db
from app.services.trial_balance_service import TrialBalanceService

router = APIRouter()


@router.get("/test")
def test_endpoint():
    return {"message": "✅ Profit & Loss router is WORKING!"}


@router.get("/")
def get_profit_loss(
    from_date: date = Query(...),
    to_date: date = Query(...),
    company_id: int = Query(...),
    db: Session = Depends(get_db)
):
    try:

        if from_date > to_date:
            raise HTTPException(
                status_code=400,
                detail="from_date cannot be greater than to_date"
            )

        result = ProfitLossService.get_profit_loss(
            db=db,
            from_date=from_date,
            to_date=to_date,
            company_id=company_id
        )

        return {
            "success": True,
            "data": result
        }

    except HTTPException:
        raise

    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=str(e)
        )

# ─────────────────────────────────────────────
# Active Fiscal Period
# ─────────────────────────────────────────────
@router.get("/active-fiscal-period")
def get_active_fiscal_period(
    company_id: int = Query(...),
    db: Session = Depends(get_db)
):
    try:

        result = TrialBalanceService.get_active_fiscal_period(
            db=db,
            company_id=company_id
        )

        return {
            "success": True,
            "data": result
        }

    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=str(e)
        )