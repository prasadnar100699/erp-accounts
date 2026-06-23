# backend/app/services/accounting/supplier_posting_helper.py

"""
Reusable Supplier Financial Posting Helper

Purpose
-------
Centralized reusable GL posting helper for:
- Supplier Payments
- AP Credit Notes
- AP Debit Notes
- Future AP Adjustments

Features
--------
✓ Automatically resolves supplier ledger
✓ Uses supplier_coa_mapping
✓ Uses EventPostingService
✓ No hardcoded supplier accounts
✓ ERP-standard accounting architecture
✓ Reusable across AP module

Author
------
Tej ERP Accounting Engine
"""

from decimal import Decimal
from datetime import date, datetime
from sqlalchemy.orm import Session
from sqlalchemy import text

from app.core.logging import logger
from app.services.coa_service import ensure_supplier_ledger
from app.services.accounting.event_posting_service import EventPostingService


class SupplierPostingHelper:

    POSTING_MATRIX = {
        "SUPPLIER_PAYMENT": {
            "event_code": "SUPPLIER_PAYMENT",
            "description": "Supplier Payment Posting"
        },

        "AP_CREDIT_NOTE": {
            "event_code": "AP_CREDIT_NOTE",
            "description": "AP Credit Note Posting"
        },

        "AP_DEBIT_NOTE": {
            "event_code": "AP_DEBIT_NOTE",
            "description": "AP Debit Note Posting"
        }
    }

    @staticmethod
    def resolve_supplier_ledger(
        db: Session,
        supplier_key: int,
        company_key: int | str = 1,
    ) -> int:
        """
        Resolve supplier payable ledger automatically.

        Uses:
        supplier_coa_mapping

        Auto-creates ledger if missing using:
        ensure_supplier_ledger()
        """

        try:
            supplier_ledger_id = ensure_supplier_ledger(
                db=db,
                supplier_key=int(supplier_key),
                company_key=str(company_key)
            )

            logger.info(
                f"[SUPPLIER_LEDGER] "
                f"Supplier={supplier_key} "
                f"Ledger={supplier_ledger_id}"
            )

            return int(supplier_ledger_id)

        except Exception as e:
            logger.error(
                f"[SUPPLIER_LEDGER] Failed "
                f"Supplier={supplier_key} "
                f"Error={str(e)}",
                exc_info=True
            )
            raise ValueError(
                f"Failed to resolve supplier ledger: {str(e)}"
            )

    @staticmethod
    def create_supplier_financial_posting(
        db: Session,
        *,
        transaction_type: str,
        supplier_key: int,
        company_key: int | str,
        amount: Decimal | float | int,
        offset_ledger_id: int,
        reference_id: int,
        reference_no: str,
        user_id: int,
        currency: str = "INR",
        posting_date: date | datetime | None = None,
        fiscal_period_id: int | None = None,
        narration: str | None = None,
    ) -> dict:
        """
        Create reusable supplier financial GL posting.

        Supported transaction types:
        --------------------------------
        - SUPPLIER_PAYMENT
        - AP_CREDIT_NOTE
        - AP_DEBIT_NOTE

        Parameters
        ----------
        supplier_key:
            Supplier master key

        offset_ledger_id:
            Expense / Purchase Return / Bank / Cash ledger

        amount:
            Transaction amount

        reference_id:
            Source document ID

        reference_no:
            Voucher/document number

        Example
        -------
        AP Credit Note:
            Dr Supplier
            Cr Purchase Return

        AP Debit Note:
            Dr Expense
            Cr Supplier
        """

        try:

            # ---------------------------------------------------------
            # VALIDATIONS
            # ---------------------------------------------------------

            if transaction_type not in SupplierPostingHelper.POSTING_MATRIX:
                raise ValueError(
                    f"Unsupported transaction type: {transaction_type}"
                )

            if Decimal(str(amount)) <= 0:
                raise ValueError("Amount must be greater than zero")

            if not offset_ledger_id:
                raise ValueError("offset_ledger_id is required")

            # ---------------------------------------------------------
            # NORMALIZE VALUES
            # ---------------------------------------------------------

            amount = Decimal(str(amount))
            company_key = int(company_key)

            if not posting_date:
                posting_date = date.today()

            if isinstance(posting_date, datetime):
                posting_date = posting_date.date()

            config = SupplierPostingHelper.POSTING_MATRIX[
                transaction_type
            ]

            # ---------------------------------------------------------
            # RESOLVE SUPPLIER LEDGER
            # ---------------------------------------------------------

            supplier_ledger_id = (
                SupplierPostingHelper.resolve_supplier_ledger(
                    db=db,
                    supplier_key=supplier_key,
                    company_key=company_key
                )
            )

            # ---------------------------------------------------------
            # BUILD CONTEXT
            # ---------------------------------------------------------

            context = {
                "supplier_key": int(supplier_key),
                "supplier_id": int(supplier_key),

                # Dynamic accounts
                "supplier_ledger": int(supplier_ledger_id),
                "offset_ledger": int(offset_ledger_id),

                # Amount
                "amount": amount,

                # References
                "reference_id": reference_id,
                "reference_no": reference_no,

                # Meta
                "date": posting_date,
                "currency": currency,
                "fiscal_period_id": fiscal_period_id,

                # Narration
                "narration": narration or config["description"]
            }

            logger.info(
                f"[SUPPLIER_POSTING] "
                f"Type={transaction_type} "
                f"Supplier={supplier_key} "
                f"SupplierLedger={supplier_ledger_id} "
                f"OffsetLedger={offset_ledger_id} "
                f"Amount={amount}"
            )

            # ---------------------------------------------------------
            # CREATE JOURNAL
            # ---------------------------------------------------------

            posting_service = EventPostingService(db)

            journal_result = (
                posting_service.create_and_post_event_journal(
                    event_code=config["event_code"],
                    context=context,
                    company_id=company_key,
                    currency=currency,
                    performed_by_id=user_id,
                    performed_by_name="System"
                )
            )

            logger.info(
                f"[SUPPLIER_POSTING_SUCCESS] "
                f"Type={transaction_type} "
                f"Reference={reference_no}"
            )

            return {
                "success": True,
                "transaction_type": transaction_type,
                "supplier_ledger_id": supplier_ledger_id,
                "offset_ledger_id": offset_ledger_id,
                "journal_result": journal_result
            }

        except Exception as e:

            logger.error(
                f"[SUPPLIER_POSTING_FAILED] "
                f"Type={transaction_type} "
                f"Reference={reference_no} "
                f"Error={str(e)}",
                exc_info=True
            )

            raise

    @staticmethod
    def create_ap_credit_note_posting(
        db: Session,
        *,
        supplier_key: int,
        company_key: int | str,
        amount: Decimal | float | int,
        offset_ledger_id: int,
        note_id: int,
        note_number: str,
        user_id: int,
        currency: str = "INR",
        posting_date: date | None = None,
        fiscal_period_id: int | None = None,
        narration: str | None = None,
    ) -> dict:
        """
        AP CREDIT NOTE POSTING

        Accounting:
        -------------------------
        Dr Supplier Ledger
        Cr Purchase Return / Expense Reversal
        """

        return SupplierPostingHelper.create_supplier_financial_posting(
            db=db,
            transaction_type="AP_CREDIT_NOTE",
            supplier_key=supplier_key,
            company_key=company_key,
            amount=amount,
            offset_ledger_id=offset_ledger_id,
            reference_id=note_id,
            reference_no=note_number,
            user_id=user_id,
            currency=currency,
            posting_date=posting_date,
            fiscal_period_id=fiscal_period_id,
            narration=narration,
        )

    @staticmethod
    def create_ap_debit_note_posting(
        db: Session,
        *,
        supplier_key: int,
        company_key: int | str,
        amount: Decimal | float | int,
        offset_ledger_id: int,
        note_id: int,
        note_number: str,
        user_id: int,
        currency: str = "INR",
        posting_date: date | None = None,
        fiscal_period_id: int | None = None,
        narration: str | None = None,
    ) -> dict:
        """
        AP DEBIT NOTE POSTING

        Accounting:
        -------------------------
        Dr Expense / Purchase Adjustment
        Cr Supplier Ledger
        """

        return SupplierPostingHelper.create_supplier_financial_posting(
            db=db,
            transaction_type="AP_DEBIT_NOTE",
            supplier_key=supplier_key,
            company_key=company_key,
            amount=amount,
            offset_ledger_id=offset_ledger_id,
            reference_id=note_id,
            reference_no=note_number,
            user_id=user_id,
            currency=currency,
            posting_date=posting_date,
            fiscal_period_id=fiscal_period_id,
            narration=narration,
        )