from sqlalchemy.orm import Session

from app.models.masters.currency import Currency
from app.models.masters.exchange_rate import ExchangeRate
from app.models.masters.fiscal_year import FiscalYear
from app.models.masters.tax_code import TaxCode

class MasterRepo:
    def __init__(self, db: Session):
        self.db = db

    def get_exchange_rate(self, base: str, target: str, date: Date) -> ExchangeRate:
        return self.db.query(ExchangeRate).filter(
            ExchangeRate.base_currency == base,
            ExchangeRate.target_currency == target,
            ExchangeRate.date == date
        ).first()

    # Other master data queries