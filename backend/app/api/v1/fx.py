# backend/app/api/v1/fx.py
from typing import List
from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from app.api.deps import get_db
from app.services.fx_service import FXService

router = APIRouter()


# ==========================================================
# DAILY RATE REQUEST MODELS
# ==========================================================

class DailyRateItem(BaseModel):
    currency: str = Field(..., min_length=1)
    rate: float = Field(..., gt=0)


class DailyRatesBulkRequest(BaseModel):
    rate_date: str
    rates: List[DailyRateItem]

class AddRateRequest(BaseModel):
    invoice_id: int | None = None
    currency: str | None = None
    rate: float
    rate_type: str = "INVOICE"
    payment_date: str | None = None
    notes: str | None = None

# ==========================================================
# FX INVOICES
# ==========================================================

@router.get("/invoices")
def get_fx_invoices(
    module: str = Query(..., description="AR or AP"),
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db)
):
    service = FXService(db)
    return service.get_invoices(module=module, skip=skip, limit=limit)


# ==========================================================
# Invoice Creation Date Rate Adding 
# ==========================================================
@router.post("/add-rate")
def add_rate(
    payload: AddRateRequest,
    db: Session = Depends(get_db)
):
    service = FXService(db)

    return service.add_rate(
        invoice_id=payload.invoice_id,
        currency=payload.currency,
        rate=payload.rate,
        rate_type=payload.rate_type,
        payment_date=payload.payment_date,
        notes=payload.notes          # Now safe
    )

# ==========================================================
# DAILY RATE SETUP
# ==========================================================

@router.get("/daily-rates/setup")
def get_daily_rates_setup(
    rate_date: str,
    db: Session = Depends(get_db)
):
    service = FXService(db)

    return service.get_daily_rates_setup(
        rate_date=rate_date
    )


# ==========================================================
# SAVE DAILY RATES
# ==========================================================

@router.post("/daily-rates/bulk")
def save_daily_rates_bulk(
    request: DailyRatesBulkRequest,
    db: Session = Depends(get_db)
):
    service = FXService(db)

    return service.save_daily_rates_bulk(
        rate_date=request.rate_date,
        rates=request.rates
    )

# =========================================================
# LIVE DAILY RATES
# =========================================================
@router.get("/daily-rates/live")
def get_live_daily_rates(
    db: Session = Depends(get_db)
):
    service = FXService(db)

    return service.get_live_daily_rates(
    )

# =========================================================
# 
# =========================================================
@router.get("/daily-rates")
def get_daily_rates(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db)
):
    service = FXService(db)
    return service.get_daily_rates(
        skip=skip,
        limit=limit
    )


# =========================================================
# Invoice Suggestion Rates 
# =========================================================
@router.get("/suggested-rate")
def get_suggested_rate(
    currency: str,
    rate_date: str,
    db: Session = Depends(get_db)
):
    service = FXService(db)

    return service.get_suggested_rate(
        currency=currency,
        rate_date=rate_date
    )

# =========================================================
# FX VALIDATION
# =========================================================
@router.get("/validate")
def validate_fx(
    module: str,
    revaluation_date: str,
    db: Session = Depends(get_db)
):
    service = FXService(db)

    return service.validate_fx(
        module=module,
        revaluation_date=revaluation_date
    )


# =========================================================
# FX REVALUATION PREVIEW
# =========================================================
@router.get("/revaluation/preview")
def get_revaluation_preview(
    revaluation_date: str,
    module: str = Query(..., description="AP or AR"),   # ← Required
    db: Session = Depends(get_db)
):
    service = FXService(db)
    return service.get_revaluation_preview(revaluation_date=revaluation_date, module=module)


# =========================================================
# FX ACCOUNTING PREVIEW
# =========================================================
@router.get("/revaluation/accounting-preview")
def get_accounting_preview(
    revaluation_date: str,
    db: Session = Depends(get_db)
):
    service = FXService(db)

    return service.get_revaluation_accounting_preview(
        revaluation_date=revaluation_date
    )


# =========================================================
# POST FX REVALUATION
# =========================================================
@router.post("/revaluation/post")
def post_revaluation(
    revaluation_date: str,
    db: Session = Depends(get_db)
):
    service = FXService(db)

    return service.post_revaluation(
        revaluation_date=revaluation_date
    )


# =========================================================
# FX REVALUATION REVERSAL
# =========================================================
@router.post("/revaluation/reverse/{run_id}")
def reverse_revaluation(
    run_id: int,
    db: Session = Depends(get_db)
):
    service = FXService(db)

    return service.reverse_revaluation(
        run_id=run_id
    )


# =========================================================
# FX HISTORY
# =========================================================
@router.get("/history")
def get_fx_history(
    company_key: int | None = Query(None),
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db)
):
    service = FXService(db)
    return service.get_fx_history(company_key=company_key, skip=skip, limit=limit)


# =========================================================
# FX HISTORY DETAIL
# =========================================================
@router.get("/history/{run_id}")
def get_fx_history_detail(
    run_id: int,
    db: Session = Depends(get_db)
):
    service = FXService(db)

    return service.get_fx_history_detail(
        run_id=run_id
    )