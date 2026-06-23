# backend/app/schemas/trial_balance.py

from __future__ import annotations
from decimal import Decimal
from typing import List, Optional

from pydantic import BaseModel, Field


class TrialBalanceRow(BaseModel):
    id: int
    code: str
    name: str

    parent_id: Optional[int] = None
    level: int = 0

    is_group: bool = False
    allow_posting: bool = False

    opening_debit: Decimal = Decimal("0.00")
    opening_credit: Decimal = Decimal("0.00")

    period_debit: Decimal = Decimal("0.00")
    period_credit: Decimal = Decimal("0.00")

    closing_debit: Decimal = Decimal("0.00")
    closing_credit: Decimal = Decimal("0.00")

    children: List["TrialBalanceRow"] = Field(default_factory=list)

    class Config:
        from_attributes = True


class TrialBalanceTotals(BaseModel):
    opening_debit: Decimal = Decimal("0.00")
    opening_credit: Decimal = Decimal("0.00")

    period_debit: Decimal = Decimal("0.00")
    period_credit: Decimal = Decimal("0.00")

    closing_debit: Decimal = Decimal("0.00")
    closing_credit: Decimal = Decimal("0.00")


class TrialBalanceResponse(BaseModel):
    success: bool
    is_balanced: bool
    rows: List[TrialBalanceRow]
    totals: TrialBalanceTotals