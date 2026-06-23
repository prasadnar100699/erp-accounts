# backend/app/services/expense_service.py
from sqlalchemy.orm import Session
from datetime import datetime
from decimal import Decimal
import random

from app.models.expenses.expense_voucher import ExpenseVoucher
from app.schemas.expenses.expense_voucher import ExpenseVoucherCreate
from app.services.accounting.journal_service import JournalService  # ← Correct service for journal creation


class ExpenseService:
    """
    Service for creating and posting manual expense vouchers.
    Handles voucher creation + automatic journal & GL posting.
    """

    def __init__(self, db: Session):
        self.db = db
        self.journal_service = JournalService(db)  # ← Use JournalService (has create_and_post_journal)

    async def create_and_post_manual_expense(self, data: ExpenseVoucherCreate, user_id: int):
        """
        Create a manual expense voucher and automatically:
        1. Save voucher header
        2. Create & post journal entry
        3. Link journal back to voucher
        4. Mark as Posted
        """

        # Safety validations (prevent NULL / invalid data)
        if not data.amount or data.amount <= 0:
            raise ValueError("Amount is required and must be positive")

        if not data.account_id:
            raise ValueError("Expense GL account (account_id) is required")

        if not data.payment_account_id:
            raise ValueError("Payment account is required")

        # 1. Create voucher header
        voucher = ExpenseVoucher(
            voucher_number=f"EXP-{datetime.now().strftime('%Y%m')}-{random.randint(1000,9999)}",
            expense_date=data.expense_date,
            payee_name=data.payee_name.strip(),
            payment_mode_id=data.payment_mode_id,
            payment_account_id=data.payment_account_id,
            account_id=data.account_id,
            amount=data.amount,
            tax_amount=data.tax_amount or Decimal("0"),
            total_amount=(data.amount or Decimal("0")) + (data.tax_amount or Decimal("0")),
            cost_center=data.cost_center,
            reference_number=data.reference_number,
            description=data.description,
            created_by=user_id,
            status="Draft"  # temporary, will change to Posted
        )

        self.db.add(voucher)
        self.db.flush()  # Get voucher.id for reference

        # 2. Create and post journal using JournalService
        journal_result = self.journal_service.create_and_post_journal(
            date=data.expense_date,
            reference_type="expense_voucher",
            reference_id=voucher.id,
            description=data.description or f"Manual Expense Voucher {voucher.voucher_number} - {data.payee_name}",
            lines=[
                {
                    "account_id": data.account_id,
                    "debit": data.amount + (data.tax_amount or Decimal("0")),
                    "description": f"Expense - {data.payee_name}"
                },
                {
                    "account_id": data.payment_account_id,
                    "credit": data.amount + (data.tax_amount or Decimal("0")),
                    "description": f"Payment via mode ID {data.payment_mode_id}"
                }
            ],
            auto_post=True,          # auto-post to GL
            created_by=user_id
        )

        # 3. Link journal back to voucher
        voucher.journal_entry_id = journal_result["journal_id"]
        voucher.status = "Posted"

        # 4. Commit everything
        self.db.commit()

        # Return success response
        return {
            "success": True,
            "voucher_id": voucher.id,
            "voucher_number": voucher.voucher_number,
            "journal_id": journal_result["journal_id"],
            "status": journal_result["status"],
            "message": "Expense voucher created and posted successfully"
        }