from sqlalchemy.orm import Session

from app.repositories.expense_repo import ExpenseRepo
from app.services.ledger_engine.posting_engine import PostingEngine
from app.schemas.expenses import ExpenseCreate
from app.models.expenses.expense import Expense

class ExpenseService:
    def __init__(self, db: Session):
        self.repo = ExpenseRepo(db)
        self.ledger = PostingEngine(db)

    def process_expense(self, expense_data: ExpenseCreate) -> Expense:
        expense = Expense(**expense_data.dict())
        expense = self.repo.create_expense(expense)
        self.ledger.post_journal_from_expense(expense)
        return expense