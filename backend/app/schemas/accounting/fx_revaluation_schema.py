from pydantic import BaseModel
from datetime import date, datetime
from typing import List, Optional


# ───────────────────────────────────────────────
# LINE SCHEMA
# ───────────────────────────────────────────────
class FXRevaluationLineBase(BaseModel):
    source_invoice_id: int
    party_key: int
    old_rate: float
    new_rate: float
    foreign_amount: float
    variance: float


class FXRevaluationLineResponse(FXRevaluationLineBase):
    id: int
    run_id: int
    created_at: datetime

    class Config:
        from_attributes = True


# ───────────────────────────────────────────────
# RUN SCHEMA
# ───────────────────────────────────────────────
class FXRevaluationRunBase(BaseModel):
    company_key: int
    module: str
    revaluation_date: date


class FXRevaluationRunResponse(FXRevaluationRunBase):
    id: int
    total_gain: float
    total_loss: float
    status: str
    created_at: datetime

    lines: Optional[List[FXRevaluationLineResponse]] = []

    class Config:
        from_attributes = True