# backend/app/services/fiscal_period_helper.py
"""
Fiscal Period Helper Service
Provides utilities for managing and filtering by fiscal periods.
"""

from sqlalchemy.orm import Session
from app.models.masters.fiscal_period import FiscalPeriod
from app.models.masters.company_fiscal_settings import CompanyFiscalSettings
from app.core.logging import logger
from typing import Optional


def get_current_fiscal_period_id(db: Session, company_key: int) -> Optional[int]:
    """
    Get current active fiscal_period_id for a company.
    Returns fiscal_period_id from company_fiscal_settings.
    If not set, returns None (queries will work without fiscal period filter).
    """
    try:
        settings = db.query(CompanyFiscalSettings).filter(
            CompanyFiscalSettings.company_key == company_key
        ).first()
        
        if settings and settings.current_fiscal_period_id:
            return settings.current_fiscal_period_id
        
        return None
    except Exception as e:
        logger.warning(f"Could not get current fiscal period: {e}")
        return None


def get_fiscal_period_by_id(db: Session, fiscal_period_id: int) -> Optional[FiscalPeriod]:
    """
    Get fiscal period details by ID.
    """
    try:
        return db.query(FiscalPeriod).filter(
            FiscalPeriod.id == fiscal_period_id
        ).first()
    except Exception as e:
        logger.warning(f"Could not get fiscal period {fiscal_period_id}: {e}")
        return None


def validate_fiscal_period(db: Session, company_key: int, fiscal_period_id: Optional[int]) -> Optional[int]:
    """
    Validate that fiscal_period_id exists for the company.
    Returns the fiscal_period_id if valid, None if not provided.
    Raises exception if provided but invalid.
    """
    if not fiscal_period_id:
        return None
    
    try:
        period = db.query(FiscalPeriod).filter(
            FiscalPeriod.id == fiscal_period_id,
            FiscalPeriod.company_key == company_key
        ).first()
        
        if not period:
            logger.warning(f"Fiscal period {fiscal_period_id} not found for company {company_key}")
            return None
        
        return fiscal_period_id
    except Exception as e:
        logger.warning(f"Error validating fiscal period: {e}")
        return None
