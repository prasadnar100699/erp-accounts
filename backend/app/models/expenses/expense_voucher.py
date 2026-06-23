# backend/app/models/expenses/expense_voucher.py
from sqlalchemy import Column, Integer, Date, Numeric, String, ForeignKey, DateTime, Text
from datetime import datetime
from app.db.base import Base


class ExpenseVoucher(Base):
    """
    ExpenseVoucher Model - represents a manual expense voucher for GL posting.
    """
    __tablename__ = "expense_vouchers"

    id = Column(Integer, primary_key=True, index=True)
    
    # Reference
    voucher_number = Column(String(100), unique=True, nullable=False, index=True)
    
    # Dates
    expense_date = Column(Date, nullable=False)
    bill_date = Column(Date, nullable=True)
    
    # Payee
    payee_name = Column(String(255), nullable=False)
    
    # Amount details
    amount = Column(Numeric(15, 2), nullable=False)
    tax_amount = Column(Numeric(15, 2), nullable=False, default=0)
    total_amount = Column(Numeric(15, 2), nullable=False)
    
    # Account references
    payment_mode_id = Column(Integer, ForeignKey("payment_mode.id"), nullable=False)
    payment_account_id = Column(Integer, ForeignKey("chart_of_accounts.id"), nullable=False)
    account_id = Column(Integer, ForeignKey("chart_of_accounts.id"), nullable=False)
    
    # Fiscal Period Reference
    fiscal_period_id = Column(Integer, nullable=True, index=True)
    
    # Optional fields
    cost_center = Column(String(100), nullable=True)
    reference_number = Column(String(100), nullable=True)
    description = Column(Text, nullable=True)
    attachment_path = Column(String(255), nullable=True)
    
    # GL posting reference
    journal_entry_id = Column(Integer, ForeignKey("journal_entries.id"), nullable=True)
    
    # Status
    status = Column(String(50), nullable=False, default='Draft')  # Draft, Posted, Cancelled
    
    # Audit
    created_by = Column(Integer, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=True)
    
    def __repr__(self):
        return f"<ExpenseVoucher(id={self.id}, voucher_number={self.voucher_number}, amount={self.amount}, status={self.status})>"
