# backend/app/models/expenses/expense.py
from sqlalchemy import Column, Integer, Date, Numeric, String, ForeignKey

from app.db.base import Base

class Expense(Base):
    __tablename__ = "expenses"

    id = Column(Integer, primary_key=True, index=True)
    date = Column(Date, nullable=False)
    amount = Column(Numeric(15, 2), nullable=False)
    currency = Column(String(3), nullable=False)
    description = Column(String(255))
    account_id = Column(Integer, ForeignKey("chart_of_accounts.id"), nullable=False)
    tax_code_id = Column(Integer, ForeignKey("tax_codes.id"))
    journal_entry_id = Column(Integer, ForeignKey("journal_entries.id"))