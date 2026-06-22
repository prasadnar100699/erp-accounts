from sqlalchemy.orm import Session
from datetime import date

from app.repositories.master_repo import MasterRepo
from app.repositories.accounting_repo import AccountingRepo
from app.services.ledger_engine.posting_engine import PostingEngine
from app.models.accounting.fx_revaluation import FXRevaluation

class FXService:
    def __init__(self, db: Session):
        self.master_repo = MasterRepo(db)
        self.accounting_repo = AccountingRepo(db)
        self.ledger = PostingEngine(db)

    def revalue(self, reval_date: date, currency: str):
        rate = self.master_repo.get_exchange_rate("USD", currency, reval_date)  # Assume base USD
        if not rate:
            raise DomainException("No exchange rate found")
        # Calculate unrealized gain/loss from open positions
        # e.g., query AR/AP/GL for foreign balances
        gain_loss = 0  # Placeholder calculation
        reval = FXRevaluation(date=reval_date, currency=currency, rate=rate.rate, gain_loss=gain_loss)
        self.accounting_repo.create_reval(reval)
        self.ledger.post_fx_journal(reval)
        return reval