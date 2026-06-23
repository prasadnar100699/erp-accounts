# backend/app/schemas/accounting/fx_daily_rate.py
from pydantic import BaseModel
from typing import List


class DailyRateItem(BaseModel):
    currency: str
    rate: float


class DailyRatesBulkRequest(BaseModel):
    company_key: int
    rate_date: str
    rates: List[DailyRateItem]


class DailyRateResponse(BaseModel):
    currency: str
    currency_name: str | None = None
    previous_rate: float | None = None
    rate: float | None = None