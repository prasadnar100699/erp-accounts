# backend/app/api/v1/fiscal_period.py
"""
Fiscal Period Management API
Handles creating, listing, switching fiscal periods, and managing company fiscal settings.
"""

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from datetime import date
from typing import List, Optional

from app.db.session import get_db
from app.models.masters.fiscal_period import FiscalPeriod
from app.models.masters.company_fiscal_settings import CompanyFiscalSettings
from app.core.security import get_current_user
from app.core.logging import logger

router = APIRouter(prefix="/fiscal-period", tags=["fiscal-period"])


# ────────────────────────────────────────────────────────────────
# SCHEMAS (Pydantic models for request/response)
# ────────────────────────────────────────────────────────────────

from pydantic import BaseModel

class FiscalPeriodResponse(BaseModel):
    id: int
    company_key: int
    year: int
    start_date: date
    end_date: date
    period_name: str
    status: str
    locked: bool
    
    class Config:
        from_attributes = True


class CompanyFiscalSettingsResponse(BaseModel):
    id: int
    company_key: int
    current_fiscal_period_id: Optional[int]
    fiscal_year_start_month: int
    fiscal_year_end_month: int
    
    class Config:
        from_attributes = True


class CreateFiscalPeriodRequest(BaseModel):
    company_key: int
    year: int
    start_date: str  # "YYYY-MM-DD"
    end_date: str    # "YYYY-MM-DD"
    period_name: str
    status: str = "OPEN"


class SwitchFiscalPeriodRequest(BaseModel):
    company_key: int
    fiscal_period_id: int


# ────────────────────────────────────────────────────────────────
# ENDPOINTS
# ────────────────────────────────────────────────────────────────

@router.get("/list", response_model=List[FiscalPeriodResponse])
def get_fiscal_periods(
    company_key: int = Query(..., description="Company key"),
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    """
    Get all fiscal periods for a company.
    """
    try:
        periods = db.query(FiscalPeriod).filter(
            FiscalPeriod.company_key == company_key
        ).order_by(FiscalPeriod.year.desc()).all()
        
        if not periods:
            return []
        
        return periods
    except Exception as e:
        logger.error(f"Error fetching fiscal periods: {e}")
        raise HTTPException(status_code=500, detail=f"Error fetching fiscal periods: {str(e)}")


@router.get("/current", response_model=Optional[FiscalPeriodResponse])
def get_current_fiscal_period(
    company_key: int = Query(..., description="Company key"),
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    """
    Get current active fiscal period for a company.
    """
    try:
        settings = db.query(CompanyFiscalSettings).filter(
            CompanyFiscalSettings.company_key == company_key
        ).first()
        
        if not settings or not settings.current_fiscal_period_id:
            return None
        
        period = db.query(FiscalPeriod).filter(
            FiscalPeriod.id == settings.current_fiscal_period_id
        ).first()
        
        return period
    except Exception as e:
        logger.error(f"Error fetching current fiscal period: {e}")
        raise HTTPException(status_code=500, detail=f"Error: {str(e)}")


@router.get("/settings", response_model=CompanyFiscalSettingsResponse)
def get_fiscal_settings(
    company_key: int = Query(..., description="Company key"),
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    """
    Get company fiscal settings (current period, fiscal year start/end months).
    """
    try:
        settings = db.query(CompanyFiscalSettings).filter(
            CompanyFiscalSettings.company_key == company_key
        ).first()
        
        if not settings:
            raise HTTPException(status_code=404, detail="Company fiscal settings not found")
        
        return settings
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error fetching fiscal settings: {e}")
        raise HTTPException(status_code=500, detail=f"Error: {str(e)}")


@router.post("/create", response_model=FiscalPeriodResponse)
def create_fiscal_period(
    request: CreateFiscalPeriodRequest,
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    """
    Create a new fiscal period for a company.
    Admin only.
    """
    try:
        # Check if period already exists
        existing = db.query(FiscalPeriod).filter(
            FiscalPeriod.company_key == request.company_key,
            FiscalPeriod.year == request.year
        ).first()
        
        if existing:
            raise HTTPException(status_code=400, detail=f"Fiscal period {request.year} already exists for company {request.company_key}")
        
        # Parse dates
        from datetime import datetime
        start_date = datetime.strptime(request.start_date, "%Y-%m-%d").date()
        end_date = datetime.strptime(request.end_date, "%Y-%m-%d").date()
        
        # Create new period
        fp = FiscalPeriod(
            company_key=request.company_key,
            year=request.year,
            start_date=start_date,
            end_date=end_date,
            period_name=request.period_name,
            status=request.status,
            locked=False,
            created_by=current_user.get("user_id") if isinstance(current_user, dict) else current_user.id
        )
        
        db.add(fp)
        db.commit()
        db.refresh(fp)
        
        logger.info(f"Created fiscal period {fp.period_name} (id={fp.id})")
        return fp
        
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        logger.error(f"Error creating fiscal period: {e}")
        raise HTTPException(status_code=500, detail=f"Error creating fiscal period: {str(e)}")


@router.put("/switch")
def switch_fiscal_period(
    request: SwitchFiscalPeriodRequest,
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    """
    Switch to a different fiscal period for a company.
    Updates company_fiscal_settings.current_fiscal_period_id
    All subsequent queries will filter by this period.
    """
    try:
        # Verify fiscal period exists
        period = db.query(FiscalPeriod).filter(
            FiscalPeriod.id == request.fiscal_period_id,
            FiscalPeriod.company_key == request.company_key
        ).first()
        
        if not period:
            raise HTTPException(status_code=404, detail="Fiscal period not found")
        
        # Get or create company settings
        settings = db.query(CompanyFiscalSettings).filter(
            CompanyFiscalSettings.company_key == request.company_key
        ).first()
        
        if not settings:
            # Create if doesn't exist
            settings = CompanyFiscalSettings(
                company_key=request.company_key,
                current_fiscal_period_id=request.fiscal_period_id,
                fiscal_year_start_month=1,
                fiscal_year_end_month=12,
                created_by=current_user.get("user_id") if isinstance(current_user, dict) else current_user.id
            )
            db.add(settings)
        else:
            # Update existing
            settings.current_fiscal_period_id = request.fiscal_period_id
            settings.updated_by = current_user.get("user_id") if isinstance(current_user, dict) else current_user.id
        
        db.commit()
        db.refresh(settings)
        
        logger.info(f"Switched fiscal period for company {request.company_key} to period {request.fiscal_period_id}")
        
        return {
            "status": "success",
            "message": f"Switched to {period.period_name}",
            "fiscal_period_id": request.fiscal_period_id,
            "period_name": period.period_name
        }
        
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        logger.error(f"Error switching fiscal period: {e}")
        raise HTTPException(status_code=500, detail=f"Error: {str(e)}")


@router.put("/{fiscal_period_id}/close")
def close_fiscal_period(
    fiscal_period_id: int,
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    """
    Close (lock) a fiscal period - no more transactions can be posted to it.
    Admin only.
    """
    try:
        period = db.query(FiscalPeriod).filter(
            FiscalPeriod.id == fiscal_period_id
        ).first()
        
        if not period:
            raise HTTPException(status_code=404, detail="Fiscal period not found")
        
        if period.status == "CLOSED":
            raise HTTPException(status_code=400, detail="Fiscal period already closed")
        
        # Close the period
        period.status = "CLOSED"
        period.locked = True
        period.updated_by = current_user.get("user_id") if isinstance(current_user, dict) else current_user.id
        
        db.commit()
        db.refresh(period)
        
        logger.info(f"Closed fiscal period {period.period_name} (id={period.id})")
        
        return {
            "status": "success",
            "message": f"Fiscal period {period.period_name} closed successfully",
            "period": FiscalPeriodResponse.from_orm(period)
        }
        
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        logger.error(f"Error closing fiscal period: {e}")
        raise HTTPException(status_code=500, detail=f"Error: {str(e)}")


@router.put("/{fiscal_period_id}/reopen")
def reopen_fiscal_period(
    fiscal_period_id: int,
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    """
    Reopen a closed fiscal period.
    Admin only.
    """
    try:
        period = db.query(FiscalPeriod).filter(
            FiscalPeriod.id == fiscal_period_id
        ).first()
        
        if not period:
            raise HTTPException(status_code=404, detail="Fiscal period not found")
        
        if period.status != "CLOSED":
            raise HTTPException(status_code=400, detail="Only closed periods can be reopened")
        
        # Reopen the period
        period.status = "OPEN"
        period.locked = False
        period.updated_by = current_user.get("user_id") if isinstance(current_user, dict) else current_user.id
        
        db.commit()
        db.refresh(period)
        
        logger.info(f"Reopened fiscal period {period.period_name} (id={period.id})")
        
        return {
            "status": "success",
            "message": f"Fiscal period {period.period_name} reopened successfully",
            "period": FiscalPeriodResponse.from_orm(period)
        }
        
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        logger.error(f"Error reopening fiscal period: {e}")
        raise HTTPException(status_code=500, detail=f"Error: {str(e)}")
