from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from sqlalchemy import text
from app.api.deps import get_db
from app.services.trial_balance_service import TrialBalanceService

router = APIRouter(tags=["Trial Balance"])


@router.get("/test")
def test_endpoint():
    return {"message": "✅ Trial Balance router is WORKING!"}


# ─────────────────────────────────────────────
# Trial Balance Report
# ─────────────────────────────────────────────
@router.get("/")
def get_trial_balance(
    from_date: date = Query(...),
    to_date: date = Query(...),
    company_id: int = Query(...),
    include_zero_balance: bool = Query(False),
    db: Session = Depends(get_db)
):
    try:

        if from_date > to_date:
            raise HTTPException(
                status_code=400,
                detail="from_date cannot be greater than to_date"
            )

        result = TrialBalanceService.get_trial_balance(
            db=db,
            from_date=from_date,
            to_date=to_date,
            company_id=company_id,
            include_zero_balance=include_zero_balance
        )

        return result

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


# ─────────────────────────────────────────────
# COA Root Groups Dropdown
# ─────────────────────────────────────────────
@router.get("/account-groups")
def get_account_groups(
    db: Session = Depends(get_db)
):
    try:

        result = TrialBalanceService.get_account_groups(db=db)

        return {
            "success": True,
            "data": result
        }

    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=str(e)
        )