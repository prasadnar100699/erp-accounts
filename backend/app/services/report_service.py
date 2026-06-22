from sqlalchemy.orm import Session

from app.repositories.accounting_repo import AccountingRepo
from app.repositories.ar_repo import ARRepo
from app.repositories.ap_repo import APRepo

class ReportService:
    def __init__(self, db: Session):
        self.accounting_repo = AccountingRepo(db)
        self.ar_repo = ARRepo(db)
        self.ap_repo = APRepo(db)

    def generate_trial_balance(self, date):
        # Query sums from GL
        return []  # Return data structure

    def generate_aging_report(self, type: str):
        if type == "AR":
            # From ar_aging
            pass
        # Tax reports, etc.