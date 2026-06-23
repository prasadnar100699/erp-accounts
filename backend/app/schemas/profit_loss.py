from decimal import Decimal
from typing import List

from pydantic import BaseModel


class ProfitLossRow(BaseModel):
    id: int
    code: str
    name: str
    amount: Decimal


class ProfitLossResponse(BaseModel):
    success: bool

    income: List[ProfitLossRow]
    expenses: List[ProfitLossRow]

    total_income: Decimal
    total_expenses: Decimal

    net_profit: Decimal