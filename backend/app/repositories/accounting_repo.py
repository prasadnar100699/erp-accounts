from typing import Optional, Tuple, List, Dict
from decimal import Decimal
from datetime import datetime

from sqlalchemy import select, func, literal
from sqlalchemy.orm import Session           # ← This was missing!

from app.models.accounting.general_ledger import GeneralLedgerEntry


def get_general_ledger(
    db: Session,
    account_id: int,
    start_date: Optional[datetime] = None,
    end_date: Optional[datetime] = None,
    fiscal_year_start: Optional[datetime] = None,
) -> Tuple[List[Dict], Dict]:
    """
    Fetch ledger entries with running balance.
    Uses func.coalesce to guarantee running_balance is never NULL.
    """
    query = select(
        GeneralLedgerEntry.id,
        GeneralLedgerEntry.posting_date,
        GeneralLedgerEntry.debit,
        GeneralLedgerEntry.credit,
        GeneralLedgerEntry.reference_type,
        GeneralLedgerEntry.reference_id,
        GeneralLedgerEntry.reference_number,
        GeneralLedgerEntry.description,
        func.coalesce(
            func.sum(GeneralLedgerEntry.debit - GeneralLedgerEntry.credit)
            .over(
                order_by=GeneralLedgerEntry.posting_date,
                rows=(None, 0)  # unbounded preceding to current row
            ),
            literal(Decimal('0.00'))
        ).label("running_balance")
    ).where(
        GeneralLedgerEntry.account_id == account_id
    ).order_by(
        GeneralLedgerEntry.posting_date,
        GeneralLedgerEntry.id
    )

    if start_date:
        query = query.where(GeneralLedgerEntry.posting_date >= start_date)
    if end_date:
        query = query.where(GeneralLedgerEntry.posting_date <= end_date)

    result = db.execute(query)
    rows = result.all()

    entries = []
    for row in rows:
        entries.append({
            "id": row.id,
            "posting_date": row.posting_date.isoformat() if row.posting_date else None,
            "debit": float(row.debit) if row.debit is not None else 0.0,
            "credit": float(row.credit) if row.credit is not None else 0.0,
            "reference_type": row.reference_type or "",
            "reference_id": row.reference_id,
            "reference_number": row.reference_number or "",
            "description": row.description or "",
            "balance": float(row.running_balance),
        })

    # Opening balance
    opening_balance = Decimal("0")
    opening_filter = []
    if start_date:
        opening_filter.append(GeneralLedgerEntry.posting_date < start_date)
    elif fiscal_year_start:
        opening_filter.append(GeneralLedgerEntry.posting_date < fiscal_year_start)

    if opening_filter:
        opening_query = select(
            func.sum(GeneralLedgerEntry.debit - GeneralLedgerEntry.credit)
        ).where(
            GeneralLedgerEntry.account_id == account_id,
            *opening_filter
        )
        opening_result = db.execute(opening_query)
        opening_balance = opening_result.scalar() or Decimal("0")

    total_debit = sum(e["debit"] for e in entries)
    total_credit = sum(e["credit"] for e in entries)
    closing_balance = float(opening_balance) + total_debit - total_credit

    summary = {
        
        "total_debit": total_debit,
        "total_credit": total_credit,
        "opening_balance": float(opening_balance),
        "closing_balance": closing_balance,
    }

    return entries, summary