# app/api/v1/general_ledger.py
from fastapi import APIRouter, Depends, HTTPException, Query, Body, Request, Path
from sqlalchemy.orm import Session
from sqlalchemy import func
from datetime import datetime, timedelta, date
from decimal import Decimal
from typing import List, Optional
from app.core.config import settings
import logging
import random
import string
# Dependencies
from app.api.deps import DBSession, CurrentUser, get_db

# Models
from app.models.audit.accounting_sync_log import AccountingSyncLog
from app.models.accounting.chart_of_accounts import ChartOfAccount
from app.models.accounting.general_ledger import GeneralLedgerEntry
from app.models.accounting import (
    AccountingEvent, 
    AccountingEventMappingLine, 
    JournalEntry, 
    JournalLine
)
from app.models.accounting.payment_mode import PaymentMode

# Schemas
from app.schemas.accounting.chart_of_accounts import COACreate, COAUpdate
from app.schemas.accounting.general_ledger import GeneralLedgerResponse
from app.schemas.accounting.events import (
    SalesInvoiceEventRequest,
    PurchaseInvoiceEventRequest,
    CustomerPaymentEventRequest,
    SupplierPaymentEventRequest,
    ExpenseEventRequest,
    JournalCreationResponse,
)

# Services
from app.services.ledger_service import fetch_general_ledger
from app.services.accounting.posting_service import PostingService
from app.services.accounting.event_posting_service import EventPostingService
from app.services.accounting.journal_service import JournalService
from app.services.audit_service import AuditService
from app.services.ar_service import ARService
from app.services.ap_ledger_service import APLedgerService

# Other
from app.models.ar.ar_invoice_state import ARInvoiceState
from app.models.ap.ap_ledger import APLedger
from app.models.ap.ap_supplier_account import APSupplierAccount
from app.models.integration.commercial_invoice import ExternalCommercialInvoice
from app.models.ap.ap_invoice_state import APInvoiceState
from sqlalchemy.orm import joinedload
from app.schemas.accounting.payment_mode import PaymentModeCreate, PaymentModeResponse
from app.db.sales_db_session import SalesSessionLocal
from app.db.purchase_db_session import PurchaseSessionLocal
from sqlalchemy import text
from app.api.v1.voucher_pdf import voucher_pdf


router = APIRouter( prefix="/general-ledger", tags=["General Ledger"] )


# --------------------------------------------------------------------------
# General Ledger View
# --------------------------------------------------------------------------
@router.get("/{account_id}")
def get_general_ledger_view(
    account_id: int,

    from_date: Optional[date] = Query(None, alias="from"),
    to_date: Optional[date] = Query(None, alias="to"),

    period: str = Query("current_fiscal"),

    voucher_types: Optional[List[str]] = Query(
        None,
        alias="voucherTypes"
    ),

    min_amount: Optional[float] = Query(None),
    max_amount: Optional[float] = Query(None),

    fiscal_period_id: Optional[int] = Query(None),

    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0),

    db: Session = Depends(get_db),
):
    """
    General Ledger API
    """

    try:

        from app.models.masters.fiscal_period import FiscalPeriod
        from app.models.masters.company_fiscal_settings import (
            CompanyFiscalSettings,
        )

        fiscal_period = None
        fiscal_year_start = None
        actual_period_id = fiscal_period_id

        # --------------------------------------------------------
        # Convert UI dates
        # --------------------------------------------------------

        start_date = (
            datetime.combine(
                from_date,
                datetime.min.time()
            )
            if from_date
            else None
        )

        end_date = (
            datetime.combine(
                to_date,
                datetime.max.time()
            )
            if to_date
            else None
        )

        # --------------------------------------------------------
        # Resolve Fiscal Period
        # --------------------------------------------------------

        if not actual_period_id:

            current_company_key = 1

            current_settings = (
                db.query(CompanyFiscalSettings)
                .filter(
                    CompanyFiscalSettings.company_key
                    == current_company_key
                )
                .first()
            )

            if (
                current_settings
                and current_settings.current_fiscal_period_id
            ):

                actual_period_id = (
                    current_settings.current_fiscal_period_id
                )

            else:

                latest_period = (
                    db.query(FiscalPeriod)
                    .filter(
                        FiscalPeriod.company_key
                        == current_company_key
                    )
                    .order_by(FiscalPeriod.year.desc())
                    .first()
                )

                if latest_period:
                    actual_period_id = latest_period.id
                else:
                    raise HTTPException(
                        status_code=400,
                        detail="No fiscal periods found."
                    )

        # --------------------------------------------------------
        # Load Fiscal Period
        # --------------------------------------------------------

        if actual_period_id:

            fiscal_period = (
                db.query(FiscalPeriod)
                .filter(
                    FiscalPeriod.id == actual_period_id
                )
                .first()
            )

            if fiscal_period:
                fiscal_year_start = (
                    fiscal_period.start_date
                )

        # --------------------------------------------------------
        # Apply Period Logic
        # Only if user has NOT selected dates
        # --------------------------------------------------------

        if not start_date and not end_date:

            if period == "last_30":

                start_date = (
                    datetime.now()
                    - timedelta(days=30)
                )

                end_date = datetime.now()

            elif period == "last_quarter":

                start_date = (
                    datetime.now()
                    - timedelta(days=90)
                )

                end_date = datetime.now()

            elif (
                period == "current_fiscal"
                and fiscal_period
            ):

                start_date = datetime.combine(
                    fiscal_period.start_date,
                    datetime.min.time(),
                )

                end_date = datetime.combine(
                    fiscal_period.end_date,
                    datetime.max.time(),
                )

        # --------------------------------------------------------
        # Fetch Ledger
        # --------------------------------------------------------

        response = fetch_general_ledger(
            db=db,
            account_id=account_id,

            start_date=start_date,
            end_date=end_date,

            fiscal_year_start=fiscal_year_start,

            voucher_types=voucher_types,

            min_amount=min_amount,
            max_amount=max_amount,

            fiscal_period_id=actual_period_id,

            limit=limit,
            offset=offset,
        )

        return response

    except HTTPException:
        raise

    except Exception as e:
        import traceback
        traceback.print_exc()

        raise HTTPException(
            status_code=500,
            detail=f"Internal server error: {str(e)}"
        )


# ────────────────────────────────────────────────────────────────────────────
# ACCOUNT BALANCE ENDPOINT
# ────────────────────────────────────────────────────────────────────────────
@router.get("/accounts/balances")
def get_account_balances(
    account_ids: str = Query(..., description="Comma-separated account IDs"),
    db: Session = Depends(get_db)
):
    ids = [int(i.strip()) for i in account_ids.split(",") if i.strip().isdigit()]
    if not ids:
        return {"balances": {}}

    balances = (
        db.query(
            GeneralLedgerEntry.account_id,
            func.sum(GeneralLedgerEntry.debit - GeneralLedgerEntry.credit).label("balance")
        )
        .filter(GeneralLedgerEntry.account_id.in_(ids))
        .group_by(GeneralLedgerEntry.account_id)
        .all()
    )

    result = {str(acc_id): float(bal or 0) for acc_id, 
    bal in balances}
    
    # Zero for accounts with no entries
    for aid in ids:
        if str(aid) not in result:
            result[str(aid)] = 0.0

    return {"balances": result}


# ────────────────────────────────────────────────────────────────────────────
# FLAT CHART OF ACCOUNTS ENDPOINT
# ────────────────────────────────────────────────────────────────────────────
@router.get("/coa/flat")
def get_coa_flat(
    is_active: bool = True,
    fiscal_period_id: int | None = None,
    db: Session = Depends(get_db)
):
    query = db.query(ChartOfAccount).filter(
        ChartOfAccount.is_active == is_active
    )

    accounts = query.order_by(
        ChartOfAccount.code
    ).all()

    balance_query = (
        db.query(
            GeneralLedgerEntry.account_id,
            func.coalesce(
                func.sum(
                    GeneralLedgerEntry.debit -
                    GeneralLedgerEntry.credit
                ),
                0
            ).label("balance")
        )
    )

    # Apply only fiscal period filter
    if fiscal_period_id:
        balance_query = balance_query.filter(
            GeneralLedgerEntry.fiscal_period_id == fiscal_period_id
        )

    balances = dict(
        balance_query
        .group_by(
            GeneralLedgerEntry.account_id
        )
        .all()
    )

    return {
        "data": [
            {
                "id": a.id,
                "code": a.code,
                "name": a.name,
                "type": a.account_type,
                "currency": a.currency,
                "allow_posting": a.allow_posting,
                "is_group": a.is_group,
                "balance": float(
                    balances.get(a.id, 0)
                )
            }
            for a in accounts
        ],
        "count": len(accounts),
        "timestamp": datetime.utcnow().isoformat()
    }