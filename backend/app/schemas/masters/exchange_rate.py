from pydantic import BaseModel
from datetime import date, datetime
from decimal import Decimal


class ExchangeRateBase(BaseModel):
    currency_code: str
    rate: Decimal
    rate_date: date


class ExchangeRateCreate(ExchangeRateBase):
    source: str | None = "API"


class ExchangeRateResponse(ExchangeRateBase):
    id: int
    created_at: datetime
    source: str | None

    class Config:
        from_attributes = True