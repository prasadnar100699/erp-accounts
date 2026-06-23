# backend/app/services/ap_note_service.py

from sqlalchemy.orm import Session
from sqlalchemy import text

from app.schemas.ap.note import APNoteCreate
from app.repositories.ap_note_repo import APNoteRepository
from app.core.logging import logger
from app.core.config import settings
from app.services.accounting.supplier_posting_helper import (
    SupplierPostingHelper
)


class APNoteService:
    def __init__(
        self,
        db: Session,
        purchase_db: Session
    ):
        self.db = db
        self.purchase_db = purchase_db
        self.repo = APNoteRepository(db)

    # ───────────────────────────────────────────────
    # CREATE NOTE
    # ───────────────────────────────────────────────
    def create_note(
        self,
        data: APNoteCreate,
        created_by: int,
        fiscal_period_id: int | None = None
    ):
        """
        Main business logic for creating AP Debit Note.
        """

        # ───────────────────────────────────────────────
        # BASIC VALIDATIONS
        # ───────────────────────────────────────────────
        if float(data.total_amount or 0) <= 0:
            raise ValueError("Total amount must be greater than zero.")

        if (
            data.transaction_mode == "INVENTORY"
            and str(data.reference_type).upper()
            not in ["INVOICE", "AGAINST INVOICE", "AGAINST_INVOICE"]
        ):
            raise ValueError("Inventory mode requires invoice reference.")

        # ───────────────────────────────────────────────
        # SUPPLIER VALIDATION
        # ───────────────────────────────────────────────
        supplier = self.purchase_db.execute(
            text(f"""
                SELECT supplier_key, supplier_name
                FROM {settings.INVENTORY_DB_NAME}.supplier_master
                WHERE supplier_key = :supplier_id
                AND (active_status = 1 OR active_status = true)
                AND (is_delete = 0 OR is_delete IS NULL)
            """),
            {"supplier_id": data.supplier_id}
        ).fetchone()

        if not supplier:
            raise ValueError("Invalid or inactive supplier.")

        supplier_name = supplier.supplier_name

        # ───────────────────────────────────────────────
        # ENSURE AP INVOICE STATE EXISTS
        # ───────────────────────────────────────────────
        mapped_invoice_id = None

        if data.reference_invoice_id:

            invoice_state = self.db.execute(
                text("""
                    SELECT id
                    FROM ap_invoice_state
                    WHERE source_invoice_id = :invoice_id
                    LIMIT 1
                """),
                {"invoice_id": data.reference_invoice_id}
            ).fetchone()

            # AUTO CREATE IF MISSING
            if not invoice_state:

                purchase_invoice = self.purchase_db.execute(
                    text(f"""
                        SELECT
                            commercial_invoice_key,
                            invoice_number,
                            invoice_date,
                            total_amount
                        FROM {settings.INVENTORY_DB_NAME}.commercial_invoice
                        WHERE commercial_invoice_key = :invoice_id
                        LIMIT 1
                    """),
                    {"invoice_id": data.reference_invoice_id}
                ).fetchone()

                if not purchase_invoice:
                    raise ValueError(
                        f"Purchase invoice not found: {data.reference_invoice_id}"
                    )

                self.db.execute(
                    text("""
                        INSERT INTO ap_invoice_state (
                            source_invoice_id,
                            supplier_key,
                            invoice_number,
                            invoice_date,
                            currency_code,
                            total_amount,
                            outstanding_amount,
                            exchange_rate,
                            base_outstanding,
                            status,
                            is_closed
                        )
                        VALUES (
                            :source_invoice_id,
                            :supplier_key,
                            :invoice_number,
                            :invoice_date,
                            :currency_code,
                            :total_amount,
                            :outstanding_amount,
                            :exchange_rate,
                            :base_outstanding,
                            'OPEN',
                            'N'
                        )
                    """),
                    {
                        "source_invoice_id":
                            purchase_invoice.commercial_invoice_key,

                        "supplier_key":
                            data.supplier_id,

                        "invoice_number":
                            purchase_invoice.invoice_number,

                        "invoice_date":
                            purchase_invoice.invoice_date,

                        "currency_code":
                            data.currency or "USD",

                        "total_amount":
                            data.total_amount,

                        "outstanding_amount":
                            data.total_amount,

                        "exchange_rate":
                            data.fx_rate or 1,

                        "base_outstanding":
                            data.base_amount or data.total_amount,
                    }
                )

                self.db.flush()

                invoice_state = self.db.execute(
                    text("""
                        SELECT id
                        FROM ap_invoice_state
                        WHERE source_invoice_id = :invoice_id
                        LIMIT 1
                    """),
                    {"invoice_id": data.reference_invoice_id}
                ).fetchone()

            if not invoice_state:
                raise ValueError(
                    "Failed to create AP invoice state mapping."
                )

            mapped_invoice_id = invoice_state.id

            # IMPORTANT:
            # Replace Purchase Invoice ID with AP Invoice State ID
            data.reference_invoice_id = mapped_invoice_id

            for adj in data.adjustments:
                adj.invoice_id = mapped_invoice_id

        # ───────────────────────────────────────────────
        # INVENTORY MODE VALIDATION + PRICE & TAX CALCULATION
        # ───────────────────────────────────────────────
        if (
            str(note.status).upper() == "POSTED"
            and data.transaction_mode == "INVENTORY"
        ):

            if not data.items or len(data.items) == 0:
                raise ValueError("Inventory mode requires item details.")

            from decimal import Decimal

            calculated_base = Decimal('0')
            calculated_tax = Decimal('0')

            for item in data.items:

                db_item = self.purchase_db.execute(
                    text(f"""
                        SELECT
                            comm_inv_details_key,
                            balance_qty,
                            unit_price,
                            tax_per,
                            amount,
                            tax_amount,
                            net_amount
                        FROM {settings.INVENTORY_DB_NAME}.commercial_invoice_details
                        WHERE comm_inv_details_key = :id
                    """),
                    {"id": item.invoice_item_id}
                ).fetchone()

                if not db_item:
                    raise ValueError(
                        f"Invalid invoice item ID: {item.invoice_item_id}"
                    )

                if float(item.quantity or 0) <= 0:
                    raise ValueError(
                        "Return quantity must be greater than zero."
                    )

                if float(item.quantity) > float(db_item.balance_qty):
                    raise ValueError(
                        f"Return quantity exceeds balance quantity "
                        f"for item {item.invoice_item_id}"
                    )

                qty = Decimal(str(item.quantity))
                unit_price = Decimal(str(db_item.unit_price or 0))
                tax_per = Decimal(str(db_item.tax_per or 0))

                item_amount = qty * unit_price
                item_tax = item_amount * (tax_per / Decimal('100'))
                item_net = item_amount + item_tax

                item.unit_price = float(unit_price)
                item.amount = float(item_amount)
                item.tax_per = float(tax_per)
                item.tax_amount = float(item_tax)
                item.net_amount = float(item_net)

                calculated_base += item_amount
                calculated_tax += item_tax

            data.amount = float(calculated_base)
            data.tax_amount = float(calculated_tax)
            data.total_amount = float(calculated_base + calculated_tax)

        # ───────────────────────────────────────────────
        # AMOUNT VALIDATION
        # ───────────────────────────────────────────────
        calculated_total = (
            float(data.amount or 0)
            + float(data.tax_amount or 0)
        )

        if abs(
            float(data.total_amount or 0)
            - calculated_total
        ) > 0.01:
            raise ValueError(
                "Total amount mismatch with calculated values."
            )

        # ───────────────────────────────────────────────
        # CREATE NOTE RECORD
        # ───────────────────────────────────────────────
        note = self.repo.create_note(
            data=data,
            created_by=created_by
        )

        # ───────────────────────────────────────────────
        # CREATE ACCOUNTING ENTRIES
        # ───────────────────────────────────────────────
        if str(note.status).upper() == "POSTED":

            self.create_accounting_entries(
                note=note,
                data=data,
                created_by=created_by,
                supplier_name=supplier_name,
                fiscal_period_id=fiscal_period_id
            )

        self.db.commit()
        self.db.refresh(note)

        # ───────────────────────────────────────────────
        # INVENTORY UPDATE
        # ───────────────────────────────────────────────
        if (
            str(note.status).upper() == "POSTED"
            and data.transaction_mode == "INVENTORY"
        ):

            for item in data.items:
                self.purchase_db.execute(
                    text(f"""
                        UPDATE
                            {settings.INVENTORY_DB_NAME}.commercial_invoice_details
                        SET balance_qty = balance_qty + :qty
                        WHERE comm_inv_details_key = :item_id
                    """),
                    {
                        "qty": item.quantity,
                        "item_id": item.invoice_item_id
                    }
                )

            self.purchase_db.commit()

        logger.info(
            f"AP {data.note_type} Note created successfully "
            f"| Note ID: {note.id} "
            f"| Amount: {data.total_amount}"
        )

        return note

    # ───────────────────────────────────────────────
    # ACCOUNTING ENTRY CREATION - DIRECT & ROBUST
    # ───────────────────────────────────────────────
    def create_accounting_entries(
        self,
        note,
        data,
        created_by,
        supplier_name,
        fiscal_period_id=None
    ):
        """Direct journal creation for Debit Note - Most Reliable"""

        try:
            from decimal import Decimal
            from datetime import datetime
            from app.models.accounting import JournalEntry, JournalLine
            from app.services.accounting.posting_service import PostingService

            voucher_number = f"DN-{note.id:06d}"
            amount = Decimal(str(data.total_amount or 0))
            narration = data.remarks or f"Debit Note issued to {supplier_name}"

            logger.info(f"🚀 Creating Direct Journal for Debit Note {note.id} | Amount={amount}")

            # 1. Create Journal Header
            journal = JournalEntry(
                date=data.posting_date or datetime.utcnow().date(),
                description=narration,
                company_id=getattr(data, 'company_key', 1),
                currency=data.currency or 'BIF',
                exchange_rate=Decimal('1.0'),
                reference_type="AP_DEBIT_NOTE",
                reference_id=note.id,
                reference_number=voucher_number,
                voucher_type="DEBIT_NOTE",
                voucher_number=voucher_number,
                is_system_generated=True,
                is_posted=False,
                fiscal_period_id=fiscal_period_id,
            )
            self.db.add(journal)
            self.db.flush()

            # 2. Journal Lines
            # Debit → Purchase Return / Adjustment Account
            line1 = JournalLine(
                journal_id=journal.id,
                account_id=17,                       # ← Change if needed
                debit=amount,
                credit=Decimal('0'),
                line_description="Debit Note - Purchase Adjustment",
                fiscal_period_id=fiscal_period_id,
            )
            self.db.add(line1)

            # Credit → Supplier AP Ledger
            line2 = JournalLine(
                journal_id=journal.id,
                account_id=24,                       # ← Change if needed (from your log)
                debit=Decimal('0'),
                credit=amount,
                line_description=f"Credit to Supplier - {supplier_name}",
                fiscal_period_id=fiscal_period_id,
            )
            self.db.add(line2)

            self.db.flush()

            logger.info(f"Journal {journal.id} created with 2 lines")

            # 3. Post to GL
            posting_service = PostingService(self.db)
            result = posting_service.post_journal(
                journal_id=journal.id,
                user_id=created_by,
                user_name="system"
            )

            logger.info(f"✅ Debit Note Fully Posted | Journal={journal.id} | Voucher={voucher_number}")

        except Exception as e:
            logger.error(f"❌ Failed to create journal for Debit Note {note.id}: {str(e)}", exc_info=True)
            raise

    def update_invoice_outstanding(self, invoice_id, adjustment_amount):
        logger.info(f"update_invoice_outstanding SKIPPED | Invoice ID: {invoice_id}")
        return

    def update_supplier_account(self, supplier_id, company_key, amount, note_type):
        logger.info(f"update_supplier_account SKIPPED as per requirement")
        return

    def get_note(self, note_id: int):
        return self.repo.get_by_id(note_id)