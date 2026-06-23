"""
Fiscal Period Balance Service
Handles opening and closing balance calculations across fiscal periods.
When user changes FY, opening balance should be the previous year's closing balance.
"""

from typing import Optional, Tuple
from datetime import datetime, date, timedelta
from sqlalchemy.orm import Session
from sqlalchemy import func, or_
from app.models.masters.fiscal_period import FiscalPeriod
from app.models.accounting.general_ledger import GeneralLedgerEntry


def get_fiscal_period_by_id(db: Session, fiscal_period_id: int) -> Optional[FiscalPeriod]:
    """Fetch a fiscal period by ID."""
    return db.query(FiscalPeriod).filter(FiscalPeriod.id == fiscal_period_id).first()


def get_previous_fiscal_period(
    db: Session,
    current_fiscal_period_id: int,
    company_key: int
) -> Optional[FiscalPeriod]:
    """
    Get the previous fiscal period for a given fiscal period.
    Compares by year and returns the period with year = current_year - 1.
    """
    current_period = get_fiscal_period_by_id(db, current_fiscal_period_id)
    if not current_period:
        return None
    
    previous_period = db.query(FiscalPeriod).filter(
        FiscalPeriod.company_key == company_key,
        FiscalPeriod.year == current_period.year - 1
    ).first()
    
    return previous_period


def calculate_balance_for_period(
    db: Session,
    account_id: int,
    start_date: Optional[date],
    end_date: Optional[date],
    fiscal_period_id: Optional[int] = None,
    company_id: Optional[int] = None,
    exclude_fiscal_period_id: Optional[int] = None
) -> float:
    """
    Calculate the balance (sum of debit - credit) for an account within a date range.
    
    Args:
        db: Database session
        account_id: Account ID
        start_date: Include entries from this date (None = from beginning)
        end_date: Include entries up to this date (None = to end)
        fiscal_period_id: If set, only include entries matching this period (or NULL entries)
        company_id: Filter by company if provided (also includes NULL company_id entries)
        exclude_fiscal_period_id: Exclude entries from this fiscal period
    
    Returns:
        Balance as float (debit - credit sum)
    """
    filters = [GeneralLedgerEntry.account_id == account_id]
    
    if company_id is not None:
        # Include both matching company_id AND NULL company_id entries
        filters.append(or_(
            GeneralLedgerEntry.company_id == company_id,
            GeneralLedgerEntry.company_id == None
        ))
    
    if start_date:
        filters.append(GeneralLedgerEntry.posting_date >= start_date)
    
    if end_date:
        filters.append(GeneralLedgerEntry.posting_date <= end_date)
    
    if fiscal_period_id is not None:
        # Include both matching fiscal_period_id AND NULL fiscal_period_id entries
        filters.append(or_(
            GeneralLedgerEntry.fiscal_period_id == fiscal_period_id,
            GeneralLedgerEntry.fiscal_period_id == None
        ))
    
    if exclude_fiscal_period_id is not None:
        filters.append(GeneralLedgerEntry.fiscal_period_id != exclude_fiscal_period_id)
    
    # Debug: Count matching entries first
    entry_count = db.query(func.count(GeneralLedgerEntry.id)).filter(*filters).scalar() or 0
    print(f"DEBUG calculate_balance_for_period: account_id={account_id}, fiscal_period_id={fiscal_period_id}, company_id={company_id}, start={start_date}, end={end_date}, matching_entries={entry_count}")
    
    balance = db.query(
        func.coalesce(func.sum(GeneralLedgerEntry.debit - GeneralLedgerEntry.credit), 0)
    ).filter(*filters).scalar() or 0.0
    
    return float(balance)


def get_opening_balance_for_fiscal_period(
    db: Session,
    account_id: int,
    fiscal_period_id: int,
    company_id: Optional[int] = None,
    company_key: Optional[int] = None
) -> float:
    """
    Get opening balance for a fiscal period.
    
    Strategy:
    1. Fetch the current fiscal period details
    2. Find the previous fiscal period (year - 1)
    3. Calculate the closing balance of the previous period
    4. That becomes the opening balance for current period
    5. If no previous period exists, calculate from all historical entries before the start date
    
    Args:
        db: Database session
        account_id: Account ID
        fiscal_period_id: Current fiscal period ID
        company_id: Company ID (optional)
        company_key: Company key for finding previous period (required if using fiscal periods)
    
    Returns:
        Opening balance as float
    """
    print(f"DEBUG: get_opening_balance_for_fiscal_period called with fiscal_period_id={fiscal_period_id}, company_key={company_key}, account_id={account_id}")
    
    current_period = get_fiscal_period_by_id(db, fiscal_period_id)
    print(f"DEBUG: current_period = {current_period.period_name if current_period else 'None'} (year={current_period.year if current_period else 'N/A'})")
    
    if not current_period:
        return 0.0
    
    # Try to get previous fiscal period
    if company_key:
        previous_period = get_previous_fiscal_period(db, fiscal_period_id, company_key)
        print(f"DEBUG: previous_period = {previous_period.period_name if previous_period else 'None'} (year={previous_period.year if previous_period else 'N/A'})")
        
        if previous_period:
            # Calculate closing balance of previous period
            # = sum of ALL historical entries up to previous period end date
            # (NOT filtered by fiscal_period_id to include entries from ALL previous periods)
            print(f"DEBUG: Calculating closing balance for previous period from start=None to end={previous_period.end_date}")
            closing_balance = calculate_balance_for_period(
                db=db,
                account_id=account_id,
                start_date=None,  # from beginning of time
                end_date=previous_period.end_date,  # up to previous period end
                company_id=company_id,
                fiscal_period_id=None  # ALL historical entries, not just previous period
            )
            print(f"DEBUG: Previous period closing_balance = {closing_balance}")
            return float(closing_balance)
    
    # Fallback: calculate from all entries before current period start date
    print(f"DEBUG: Using fallback - calculating from start=None to end={current_period.start_date}")
    opening_balance = calculate_balance_for_period(
        db=db,
        account_id=account_id,
        start_date=None,
        end_date=current_period.start_date - timedelta(days=1),
        company_id=company_id,
        fiscal_period_id=None  # ALL historical entries, not filtered by period
    )
    print(f"DEBUG: Fallback opening_balance = {opening_balance}")
    
    return float(opening_balance)


def get_closing_balance_for_fiscal_period(
    db: Session,
    account_id: int,
    fiscal_period_id: int,
    company_id: Optional[int] = None,
) -> float:
    """
    Get closing balance for a fiscal period.
    = opening balance + (all debit - all credit within the period)
    
    Args:
        db: Database session
        account_id: Account ID
        fiscal_period_id: Fiscal period ID
        company_id: Company ID (optional)
    
    Returns:
        Closing balance as float
    """
    current_period = get_fiscal_period_by_id(db, fiscal_period_id)
    if not current_period:
        return 0.0
    
    # Get all entries within this period
    period_balance = calculate_balance_for_period(
        db=db,
        account_id=account_id,
        start_date=current_period.start_date,
        end_date=current_period.end_date,
        fiscal_period_id=fiscal_period_id,
        company_id=company_id
    )
    
    return period_balance
