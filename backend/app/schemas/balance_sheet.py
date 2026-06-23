# backend/app/schemas/balance_sheet.py
from __future__ import annotations

from typing import List

from pydantic import BaseModel


class BalanceSheetNode(BaseModel):
    id: int
    code: str
    name: str
    amount: float
    children: List["BalanceSheetNode"] = []


BalanceSheetNode.model_rebuild()


class BalanceSheetResponse(BaseModel):
    success: bool

    assets: List[BalanceSheetNode]
    liabilities: List[BalanceSheetNode]
    equity: List[BalanceSheetNode]

    current_year_profit: float

    total_assets: float
    total_liabilities: float
    total_equity: float

    difference: float

    is_balanced: bool