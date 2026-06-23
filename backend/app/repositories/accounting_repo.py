# backend/app/repositories/accounting_repo.py

from typing import Optional, Tuple, List, Dict
from datetime import datetime

from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.models.accounting.general_ledger import GeneralLedgerEntry
from app.models.accounting.journal_entry import JournalEntry
from app.services.fiscal_period_balance_service import (
    get_opening_balance_for_fiscal_period,
)


def get_general_ledger(
    db: Session,
    account_id: int,
    start_date: Optional[datetime] = None,
    end_date: Optional[datetime] = None,
    fiscal_year_start: Optional[datetime] = None,
    limit: int = 50,
    offset: int = 0,

    voucher_types: Optional[List[str]] = None,

    min_amount: Optional[float] = None,
    max_amount: Optional[float] = None,

    fiscal_period_id: Optional[int] = None,
) -> Tuple[List[Dict], Dict, int, float, float]:

    filters = [
        GeneralLedgerEntry.account_id == account_id
    ]

    if start_date:
        filters.append(
            GeneralLedgerEntry.posting_date >= start_date
        )

    if end_date:
        filters.append(
            GeneralLedgerEntry.posting_date <= end_date
        )

    # Voucher Type Filter
    if voucher_types:
        filters.append(
            JournalEntry.voucher_type.in_(voucher_types)
        )

    if min_amount is not None:
        filters.append(
            (GeneralLedgerEntry.debit - GeneralLedgerEntry.credit)
            >= min_amount
        )

    if max_amount is not None:
        filters.append(
            (GeneralLedgerEntry.debit - GeneralLedgerEntry.credit)
            <= max_amount
        )

    if fiscal_period_id is not None:
        filters.append(
            or_(
                GeneralLedgerEntry.fiscal_period_id == fiscal_period_id,
                GeneralLedgerEntry.fiscal_period_id.is_(None),
            )
        )

    # --------------------------------------------------------------
    # COUNT
    # --------------------------------------------------------------

    total_count = (
        db.query(func.count(GeneralLedgerEntry.id))
        .outerjoin(
            JournalEntry,
            JournalEntry.id == GeneralLedgerEntry.journal_entry_id
        )
        .filter(*filters)
        .scalar()
    )

    # --------------------------------------------------------------
    # FETCH ROWS
    # --------------------------------------------------------------

    rows = (
        db.query(GeneralLedgerEntry)
        .outerjoin(
            JournalEntry,
            JournalEntry.id == GeneralLedgerEntry.journal_entry_id
        )
        .filter(*filters)
        .order_by(
            GeneralLedgerEntry.posting_date,
            GeneralLedgerEntry.id
        )
        .offset(offset)
        .limit(limit)
        .all()
    )

    # --------------------------------------------------------------
    # OPENING BALANCE
    # --------------------------------------------------------------

    if fiscal_period_id is not None:

        opening_balance = (
            get_opening_balance_for_fiscal_period(
                db=db,
                account_id=account_id,
                fiscal_period_id=fiscal_period_id,
            )
            or 0.0
        )

    else:

        opening_filters = [
            GeneralLedgerEntry.account_id == account_id
        ]

        if start_date:
            opening_filters.append(
                GeneralLedgerEntry.posting_date < start_date
            )

        elif fiscal_year_start:
            opening_filters.append(
                GeneralLedgerEntry.posting_date < fiscal_year_start
            )

        opening_balance = (
            db.query(
                func.coalesce(
                    func.sum(
                        GeneralLedgerEntry.debit
                        - GeneralLedgerEntry.credit
                    ),
                    0
                )
            )
            .filter(*opening_filters)
            .scalar()
            or 0.0
        )

    # --------------------------------------------------------------
    # TOTALS
    # --------------------------------------------------------------

    total_debit = sum(
        float(row.debit or 0)
        for row in rows
    )

    total_credit = sum(
        float(row.credit or 0)
        for row in rows
    )

    closing_balance = (
        float(opening_balance)
        + total_debit
        - total_credit
    )

    # --------------------------------------------------------------
    # RESPONSE ENTRIES
    # --------------------------------------------------------------

    entries = []

    for row in rows:

        entries.append({
            "id": row.id,

            "posting_date":
                row.posting_date.isoformat()
                if row.posting_date else None,

            "debit":
                float(row.debit or 0),

            "credit":
                float(row.credit or 0),

            "reference_type":
                row.reference_type or "",

            "reference_id":
                row.reference_id,

            "reference_number":
                row.reference_number or "",

            "description":
                row.description or "",

            "balance": None,

            "journal_entry_id":
                row.journal_entry_id,

            "currency":
                row.currency,
        })

    # --------------------------------------------------------------
    # SUMMARY
    # --------------------------------------------------------------

    summary = {
        "total_debit": total_debit,
        "total_credit": total_credit,
        "opening_balance": float(opening_balance),
        "closing_balance": float(closing_balance),
    }

    return (
        entries,
        summary,
        total_count,
        float(opening_balance),
        float(closing_balance),
    )