# app/schemas/auth.py

from pydantic import BaseModel
from typing import List, Optional, Union


class LoginRequest(BaseModel):
    username: str
    password: str
    otp: int = 0


# ─────────────────────────────────────────────
# Company Context
# ─────────────────────────────────────────────

class CompanyInfo(BaseModel):
    company_key: Union[int, str]
    company_name: str
    default_currency: Optional[str] = None

# ─────────────────────────────────────────────
# Fiscal Context
# ─────────────────────────────────────────────

class FiscalInfo(BaseModel):
    fiscal_period_id: Optional[int] = None
    fiscal_year: Optional[str] = None


# ─────────────────────────────────────────────
# Auth Response
# ─────────────────────────────────────────────

class JwtResponse(BaseModel):

    # Main JWT
    token: str

    # Existing fields
    type: str
    id: int
    username: str
    email: str
    roles: List[str]

    # Duplicate compatibility fields
    accessToken: str
    tokenType: str

    # ─────────────────────────────────────────
    # NEW CONTEXT
    # ─────────────────────────────────────────

    company: Optional[CompanyInfo] = None

    fiscal: Optional[FiscalInfo] = None

    class Config:
        from_attributes = True