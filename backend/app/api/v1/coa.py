# backend/app/api/v1/coa.py
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.api.deps import get_db
from app.models.accounting.chart_of_accounts import ChartOfAccount

router = APIRouter(prefix="/coa", tags=["Chart of Accounts"])


@router.get("/accounts")
def get_accounts(company_key: int, db: Session = Depends(get_db)):
    rows = db.query(ChartOfAccount).all()

    return [
        {
            "id": r.id,
            "code": getattr(r, "account_code", getattr(r, "code", "")),
            "name": getattr(r, "account_name", getattr(r, "name", "")),
        }
        for r in rows
    ]


@router.post("/{account_id}/toggle-lock")
def toggle_lock(account_id: int, db: Session = Depends(get_db)):
    account = db.query(ChartOfAccount).filter(
        ChartOfAccount.id == account_id
    ).first()

    if not account:
        raise HTTPException(404, "Account not found")

    account.is_locked = not account.is_locked

    db.commit()

    return {
        "success": True,
        "is_locked": account.is_locked
    }