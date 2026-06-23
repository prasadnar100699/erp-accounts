# backend/app/services/company_service.py

from sqlalchemy.orm import Session
from sqlalchemy import text
from app.core.config import settings

def get_company_base_currency(db: Session, company_key: int):

    result = db.execute(text(f"""
        SELECT cm.currency_code
        FROM {settings.USER_DB_NAME}.company_master c
        JOIN {settings.USER_DB_NAME}.currency_master cm
            ON cm.currency_key = c.default_currency
        WHERE c.company_key = :company_key
    """), {"company_key": company_key}).fetchone()

    if not result:
        raise Exception("Company base currency not found")

    return result[0]