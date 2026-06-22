from sqlalchemy.orm import Session

from app.models.expenses.expense import Expense

class ExpenseRepo:
    def __init__(self, db: Session):
        self.db = db

    def create_expense(self, expense: Expense):
        self.db.add(expense)
        self.db.commit()
        self.db.refresh(expense)
        return expense