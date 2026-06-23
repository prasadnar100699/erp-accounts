# backend/app/services/accounting/event_posting_service.py
# Utility: Post supplier invoice events from GRN-Done commercial invoices
from app.models.integration.commercial_invoice import ExternalCommercialInvoice
from sqlalchemy.orm import Session
from fastapi import Query
from decimal import Decimal
from typing import Dict, Any, List, Optional
from fastapi import HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import func
from datetime import datetime
import logging

# ── Models ───────────────────────────────────────────────────────────────────
from app.models.accounting import (
    AccountingEvent,
    AccountingEventMappingLine,
    JournalEntry,
    JournalLine,
    GeneralLedgerEntry,
    ChartOfAccount,
)
from app.models.ar.ar_debtor_account import ARDebtorAccount
from app.models.accounting.payment_mode import PaymentMode
from app.models.bank_ledger_mapping import BankLedgerMapping
from app.models.integration.sales_client_master import SalesClientMaster
from app.models.integration.supplier_master import ExternalSupplierMaster
from app.db.purchase_db_session import PurchaseSessionLocal

from app.services.accounting.journal_service import JournalService

from app.services.accounting.posting_service import PostingService
from app.core.exceptions import ValidationError

logger = logging.getLogger(__name__)


class EventPostingService:
    """
    Service responsible for creating and posting journals from business events.

    Responsibilities:
    - Load event configuration & mapping lines
    - Resolve accounts (static or dynamic sources)
    - Build and validate journal header + lines
    - Persist journal & lines (flush only)
    - Trigger GL posting via PostingService
    - Prevent duplicate journals for same reference

    IMPORTANT:
    - MUST be called inside an active transaction (e.g. with db.begin())
    - Does NOT commit — outer caller is responsible for commit/rollback
    """

    def __init__(self, db: Session):
        self.db = db
        self.posting_service = PostingService(db)


    
    @staticmethod
    def post_supplier_invoices_from_grn(session: Session, company_id: int, currency: str = "INR", performed_by_id: int = 0):
        """
        Posts GRN-DONE commercial invoices as SUPPLIER_INVOICE events.
        """
        invoices = session.query(ExternalCommercialInvoice).filter(
            ExternalCommercialInvoice.shipment_status == 'GRN-DONE',
            ExternalCommercialInvoice.accounting_posted == 0
        ).all()

        logger.info(f"[SYNC] Found {len(invoices)} GRN-DONE invoices to post.")

        processed_keys = []
        failed_keys = []

        for row in invoices:
            logger.info(f"[SYNC] Processing invoice {row.commercial_invoice_key} for supplier {row.supplier_key}.")

            try:
                # ── Calculate amounts safely ─────────────────────────────────────
                total_amount = float(row.total_amount or 0)
                net_amount = total_amount

                context = {
                    "commercial_invoice_id": row.commercial_invoice_key,
                    "supplier_id": row.supplier_key,
                    "supplier_key": row.supplier_key,
                    "reference_id": row.commercial_invoice_key,
                    "invoice_number": row.invoice_number,
                    "invoice_date": row.invoice_date,
                    "date": row.invoice_date,                    # Important for voucher date

                    "net_amount": total_amount,
                    "gross_amount": float(row.gross_amount or 0),
                    "tax_amount": tax_amount,
                    "total_amount": total_amount,

                    "company_key": row.company_key,
                    "reference_no": row.invoice_number,
                }

                logger.info(f"[DEBUG] Posting context: {context}")

                # ── Post the event ───────────────────────────────────────────────
                result = EventPostingService(session).create_and_post_event_journal(
                    event_code="SUPPLIER_INVOICE",
                    context=context,
                    company_id=company_id,
                    currency=currency,
                    performed_by_id=performed_by_id,
                    performed_by_name="sync_grn"
                )

                # Mark as posted
                row.accounting_posted = True
                session.flush()  # or commit if you prefer inside loop

                logger.info(f"[SYNC] Successfully posted: {row.commercial_invoice_key}")
                processed_keys.append(row.commercial_invoice_key)

            except Exception as e:
                logger.error(f"[SYNC][ERROR] Failed to post {row.commercial_invoice_key}: {str(e)}", exc_info=True)
                failed_keys.append({
                    "key": row.commercial_invoice_key,
                    "error": str(e)
                })

        logger.info(f"[SYNC] Completed. Processed: {len(processed_keys)}, Failed: {len(failed_keys)}")

        return {
            "processed_count": len(processed_keys),
            "failed_count": len(failed_keys),
            "processed_keys": processed_keys,
            "failed_keys": failed_keys
        }

    def resolve_account(self, mapping: AccountingEventMappingLine, context: Dict[str, Any]) -> int:
        """Clean & robust account resolver for all events including SUPPLIER_PAYMENT."""
        logger.info(
            f"[RESOLVE] seq={mapping.sequence} | type={mapping.entry_type} | "
            f"source={mapping.dynamic_source} | context_keys={list(context.keys())}"
        )

        # Static account
        if mapping.account_id:
            acc = self.db.query(ChartOfAccount).get(mapping.account_id)
            if not acc or not acc.allow_posting:
                raise ValidationError(f"Static account {mapping.account_id} not found or not postable")
            logger.info(f"[RESOLVE] ✓ Static → {acc.code} ({acc.id})")
            return mapping.account_id

        if not mapping.is_dynamic or not mapping.dynamic_source:
            raise ValidationError(f"Mapping seq {mapping.sequence} is not dynamic and has no account_id")

        source = mapping.dynamic_source.lower()

        # ─────────────────────────────────────────────────────────────
        # BANK LEDGER - Used by both CUSTOMER_PAYMENT (credit) and SUPPLIER_PAYMENT (credit)
        # Can come from:
        # 1. debit_account_id → direct COA account ID (for CASH/payment mode ledger)
        # 2. bank_ledger → direct COA account ID (for domestic payments)
        # 3. bank_id → lookup in BankLedgerMapping
        # ─────────────────────────────────────────────────────────────
        if source == "bank_ledger":
            # First check if debit_account_id is provided (CASH mode with payment_mode ledger)
            if context.get("debit_account_id"):
                debit_account_id = context.get("debit_account_id")
                acc = self.db.query(ChartOfAccount).get(debit_account_id)
                if not acc:
                    raise ValidationError(f"Debit account ID {debit_account_id} not found")
                if not acc.allow_posting:
                    raise ValidationError(f"Debit account {acc.code} ({acc.name}) is not postable")
                logger.info(f"[RESOLVE] ✓ debit_account_id (CASH/payment mode) → {acc.code} ({acc.id})")
                return debit_account_id
            
            # Next check if bank_ledger is provided directly (COA account ID)
            if context.get("bank_ledger"):
                bank_ledger_id = context.get("bank_ledger")
                acc = self.db.query(ChartOfAccount).get(bank_ledger_id)
                if not acc:
                    raise ValidationError(f"Bank account ID {bank_ledger_id} not found")
                if not acc.allow_posting:
                    raise ValidationError(f"Bank account {acc.code} ({acc.name}) is not postable")
                logger.info(f"[RESOLVE] ✓ bank_ledger (direct) → {acc.code} ({acc.id})")
                return bank_ledger_id
            
            # Otherwise lookup by bank_id
            bank_id = context.get("bank_id") or context.get("payment_mode_id")
            if not bank_id:
                raise ValidationError(f"bank_id, payment_mode_id, debit_account_id, or bank_ledger required for bank_ledger (seq={mapping.sequence})")


            logger.info(f"[BANK-RESOLVE] Looking up bank_id={bank_id} for seq={mapping.sequence}")

            # Prefer default mapping, fallback to any mapping for that bank
            mapping_record = (
                self.db.query(BankLedgerMapping)
                .filter_by(bank_id=bank_id, is_default=True)
                .first()
                or self.db.query(BankLedgerMapping)
                .filter_by(bank_id=bank_id)
                .first()
            )

            if not mapping_record or not mapping_record.ledger_account_id:
                raise ValidationError(
                    f"No BankLedgerMapping found for bank_id={bank_id}. "
                    "Please map this bank in Accounting → Bank Ledger Mapping."
                )

            acc = self.db.query(ChartOfAccount).get(mapping_record.ledger_account_id)
            if not acc:
                raise ValidationError(f"Bank account ID {mapping_record.ledger_account_id} not found")
            if not acc.allow_posting:
                raise ValidationError(f"Bank account {acc.code} ({acc.name}) is not postable")

            logger.info(f"[RESOLVE] ✓ bank_ledger → {acc.code} ({acc.id}) for bank_id={bank_id}")
            return acc.id

        # ─────────────────────────────────────────────────────────────
        # SUPPLIER LEDGER
        # ─────────────────────────────────────────────────────────────
        if source == "supplier_ledger":

            supplier_id = context.get("supplier_id") or context.get("supplier_key")

            if not supplier_id:
                raise ValidationError(
                    "supplier_id/supplier_key required for supplier_ledger"
                )

            try:
                supplier_id = int(supplier_id)
            except (ValueError, TypeError):
                raise ValidationError(
                    f"Invalid supplier_id: {supplier_id}"
                )

            supplier_name = f"Supplier {supplier_id}"

            with PurchaseSessionLocal() as purchase_db:
                supplier_master = (
                    purchase_db.query(ExternalSupplierMaster)
                    .filter_by(supplier_key=supplier_id)
                    .first()
                )

            if supplier_master and supplier_master.supplier_name:
                supplier_name = supplier_master.supplier_name.strip()

            leaf_code = f"2100-{supplier_id:04d}"

            leaf_acc = (
                self.db.query(ChartOfAccount)
                .filter_by(code=leaf_code)
                .first()
            )

            if not leaf_acc:

                parent_ap = (
                    self.db.query(ChartOfAccount)
                    .filter_by(code="2100")
                    .first()
                )

                if not parent_ap:
                    raise ValidationError(
                        "Parent AP control account (code '2100') not found"
                    )

                leaf_acc = ChartOfAccount(
                    code=leaf_code,
                    name=f"Creditors - {supplier_name}",
                    account_type="LIABILITY",
                    normal_balance="CREDIT",
                    allow_posting=True,
                    is_group=False,
                    is_locked=False,
                    system_account=False,
                    is_active=True,
                    currency="INR",
                    parent_id=parent_ap.id,
                    is_default_control=False,
                )

                self.db.add(leaf_acc)
                self.db.flush()

                logger.info(
                    f"[AUTO-CREATE] Supplier ledger created: "
                    f"{leaf_code} - Creditors - {supplier_name}"
                )

            else:

                expected_name = f"Creditors - {supplier_name}"

                if leaf_acc.name != expected_name:
                    leaf_acc.name = expected_name
                    self.db.flush()

            logger.info(
                f"[RESOLVE] ✓ supplier_ledger → "
                f"{leaf_acc.code} ({leaf_acc.id})"
            )

            return leaf_acc.id

        # ─────────────────────────────────────────────────────────────
        # CUSTOMER LEDGER
        # ─────────────────────────────────────────────────────────────
        if source == "customer_ledger":
            # Keep your existing customer_ledger logic here unchanged
            client_id = context.get("client_id")
            company_key = context.get("company_key") or "ABC"

            if not client_id:
                raise ValidationError("client_id required for customer_ledger")

            debtor = self.db.query(ARDebtorAccount).filter_by(
                client_id=client_id, company_key=company_key
            ).first()

            if not debtor or not debtor.ledger_account_id:
                logger.info(f"[AUTO-CREATE] Debtor + leaf account for client {client_id}")

                from app.db.sales_db_session import SalesSessionLocal
                from sqlalchemy import text
                with SalesSessionLocal() as sales_db:
                    client_row = sales_db.execute(
                        text("SELECT client_name FROM client_master WHERE client_id = :cid"),
                        {"cid": client_id}
                    ).fetchone()
                    client_name = client_row[0].strip() if client_row and client_row[0] and client_row[0].strip() else f"Client {client_id}"

                parent_ar = self.db.query(ChartOfAccount).filter_by(code="1200").first()
                if not parent_ar:
                    raise ValidationError("Parent AR control account (code '1200') not found")

                leaf_code = f"1200-{client_id:04d}"
                leaf_acc = self.db.query(ChartOfAccount).filter_by(code=leaf_code).first()

                account_name = f"Debtors - {client_name}"
                if not leaf_acc:
                    leaf_acc = ChartOfAccount(
                        code=leaf_code,
                        name=account_name,
                        account_type="ASSET",
                        normal_balance="DEBIT",
                        allow_posting=True,
                        is_group=False,
                        is_locked=False,
                        system_account=False,
                        is_active=True,
                        currency="INR",
                        parent_id=parent_ar.id,
                        is_default_control=False,
                    )
                    self.db.add(leaf_acc)
                    self.db.flush()
                    logger.info(f"[LEAF CREATED] {leaf_code} created")
                else:
                    if leaf_acc.name != account_name:
                        leaf_acc.name = account_name
                        self.db.flush()

                if not debtor:
                    debtor = ARDebtorAccount(
                        client_id=client_id,
                        company_key=company_key,
                        ledger_account_id=leaf_acc.id,
                        credit_limit=Decimal("50000.00"),
                        status="ACTIVE"
                    )
                    self.db.add(debtor)
                else:
                    debtor.ledger_account_id = leaf_acc.id

                self.db.flush()
                self.db.refresh(debtor)

            acc = self.db.query(ChartOfAccount).get(debtor.ledger_account_id)
            if not acc or not acc.allow_posting:
                raise ValidationError(f"AR account {debtor.ledger_account_id} not found or not postable")

            logger.info(f"[RESOLVE] ✓ customer_ledger → {acc.code} ({acc.id})")
            return debtor.ledger_account_id

        # ─────────────────────────────────────────────────────────────
        # PAYMENT MODE LEDGER
        # ─────────────────────────────────────────────────────────────
        if source == "payment_mode_ledger":
            mode_id = context.get("payment_mode_id")
            if not mode_id:
                raise ValidationError("payment_mode_id required for payment_mode_ledger")

            mode = self.db.query(PaymentMode).filter_by(id=mode_id).first()
            if not mode:
                raise ValidationError(f"Payment mode ID {mode_id} not found")

            if not mode.ledger_account_id:
                raise ValidationError(f"Payment mode '{mode.name}' has no ledger account mapped")

            acc = self.db.query(ChartOfAccount).get(mode.ledger_account_id)
            if not acc or not acc.allow_posting:
                raise ValidationError(f"Ledger account {mode.ledger_account_id} not postable")

            logger.info(f"[RESOLVE] ✓ payment_mode_ledger → {acc.code} ({acc.id})")
            return mode.ledger_account_id

        # Fallback - unknown source
        raise ValidationError(
            f"Unsupported dynamic source '{mapping.dynamic_source}' for mapping seq {mapping.sequence}"
        )   # ← this line must be reached in ALL cases

    def create_and_post_event_journal(
        self,
        event_code: str,
        context: Dict[str, Any],
        company_id: int = 1,
        currency: str = "INR",
        exchange_rate: Decimal = Decimal("1.0"),
        performed_by_id: int = 0,
        performed_by_name: str = "system"
    ) -> Dict[str, Any]:
        """
        Core method: Create journal from event → resolve accounts → post to GL.
        """
        ref_id = context.get("reference_id", "unknown")
        logger.debug(f"[DEBUG-START] {event_code} | ref={ref_id} | context_keys={sorted(context.keys())}")

        # ── 1. Load event
        event = self.db.query(AccountingEvent).filter_by(
            event_code=event_code,
            is_active=True
        ).first()

        if not event:
            logger.error(f"[EVENT-NOT-FOUND] No active event for code '{event_code}'")
            raise HTTPException(404, f"Event {event_code} not found or inactive")

        logger.debug(f"[EVENT-LOADED] id={event.id} | name={event.event_name} | description={event.description}")

        # ── 2. Load mapping lines
        mappings = self.db.query(AccountingEventMappingLine).filter_by(
            event_id=event.id
        ).order_by(AccountingEventMappingLine.sequence).all()

        if not mappings:
            logger.error(f"[MAPPING-EMPTY] No mapping lines for event {event_code} (id={event.id})")
            raise ValidationError(f"No mapping lines defined for event {event_code}")

        logger.debug(f"[MAPPINGS-LOADED] {len(mappings)} lines")
        for m in mappings:
            logger.debug(f"  → seq={m.sequence:2d} | {m.entry_type:6} | "
                        f"account_id={m.account_id} | source={m.source_field} | "
                        f"dynamic={m.is_dynamic} | dyn_source={m.dynamic_source}")

        # ── 3. Build journal lines with detailed tracing
        journal_lines_data = []
        total_debit = total_credit = Decimal("0")

        for mapping in mappings:
            seq = mapping.sequence
            try:
                logger.info(f"[RESOLVE-START] {event_code} seq={seq} | {mapping.entry_type} | source={mapping.source_field} | dynamic={mapping.dynamic_source} | account_id={mapping.account_id}")

                account_id = self.resolve_account(mapping, context)
                acc = self.db.query(ChartOfAccount).get(account_id)

                logger.info(f"[ACCOUNT-RESOLVED] seq={seq} → {acc.code if acc else 'None'} ({account_id})")

                # Amount resolution
                field = mapping.source_field
                raw_value = context.get(field)
                logger.info(f"[AMOUNT-RAW] seq={seq} | field={field} | value={raw_value}")

                if raw_value is None:
                    raw_value = 0

                amount = Decimal(str(raw_value))
                logger.info(f"[AMOUNT-FINAL] seq={seq} | amount={amount}")

                if amount <= 0:
                    logger.warning(f"[SKIP-LINE] seq={seq} amount <= 0")
                    continue

                side = mapping.entry_type.upper()
                debit = amount if side == "DEBIT" else Decimal("0")
                credit = amount if side == "CREDIT" else Decimal("0")

                journal_lines_data.append({
                    "account_id": account_id,
                    "debit": debit,
                    "credit": credit,
                    "narration": mapping.description or event.event_name,
                    "seq": seq,
                    "side": side,
                })

                total_debit += debit
                total_credit += credit

                logger.info(f"[LINE-ADDED] seq={seq} | {side:6} | {acc.code} | {amount:,.2f} | {mapping.description}")

            except Exception as e:
                logger.error(f"[RESOLVE-FAIL] seq={seq} | error={str(e)}", exc_info=True)
                raise

        logger.debug(
            f"[LINES-SUMMARY] total lines={len(journal_lines_data)} "
            f"| debit={total_debit:,.2f} | credit={total_credit:,.2f}"
        )

        if abs(total_debit - total_credit) > Decimal("0.01"):
            logger.warning(
                f"[UNBALANCED-JOURNAL] {event_code} "
                f"Debit={total_debit} Credit={total_credit}"
            )

        logger.info(
            f"[POSTING] {event_code} "
            f"Dr={total_debit} Cr={total_credit}"
        )

        if not journal_lines_data:
            logger.error(
                f"[NO-LINES] {event_code} ref={ref_id} → no valid lines after resolution\n"
                f"Context keys: {sorted(context.keys())}\n"
                f"Expected fields: {[m.source_field for m in mappings]}"
            )
            raise ValidationError("No valid posting lines after amount resolution")

        # ── Duplicate check
        reference_type = event_code
        existing = self.posting_service.get_existing_journal(
            reference_type,
            ref_id
        )
        if existing:
            if existing.is_posted:
                return {
                    "status": "duplicate",
                    "journal_id": existing.id,
                    "message": "Journal already posted",
                    "voucher_number": existing.voucher_number
                }
            logger.info(
                f"[POSTING EXISTING DRAFT] journal={existing.id}"
            )
            result = self.posting_service.post_journal(
                journal_id=existing.id,
                user_id=performed_by_id,
                user_name=performed_by_name
            )
            self.db.commit()
            return {
                "status": "posted_existing",
                "journal_id": existing.id,
                "voucher_number": existing.voucher_number,
                **result
            }
        # ── Create journal header
        narration = f"{event.event_name} - {context.get('reference_no', 'auto')}"

        # ─────────────────────────────────────────────
        # Determine Voucher Type
        # ─────────────────────────────────────────────

        payment_mode = str(
            context.get("payment_mode")
            or context.get("payment_mode_name")
            or ""
        ).upper().strip()

        logger.error(
            f"[DEBUG PAYMENT MODE] "
            f"event_code={event_code} | "
            f"payment_mode={payment_mode} | "
            f"context={context}"
        )

        voucher_type = "JOURNAL"

        # SALES
        if event_code == "SALES_INVOICE":
            voucher_type = "SALES"

        # PURCHASE
        elif event_code in (
            "PURCHASE_INVOICE",
            "SUPPLIER_INVOICE"
        ):
            voucher_type = "PURCHASE"

        # CUSTOMER RECEIPTS
        elif event_code == "CUSTOMER_PAYMENT":

            if "CASH" in payment_mode.upper():
                voucher_type = "CASH_RECEIPT"
            else:
                voucher_type = "BANK_RECEIPT"

        # SUPPLIER PAYMENTS
        elif event_code == "SUPPLIER_PAYMENT":

            if "CASH" in payment_mode.upper():
                voucher_type = "CASH_PAYMENT"
            else:
                voucher_type = "BANK_PAYMENT"

        # CONTRA
        elif event_code == "CONTRA":
            voucher_type = "CONTRA"

        # JOURNAL
        elif event_code in (
            "JOURNAL",
            "EXPENSE",
            "ADJUSTMENT",
            "GENERAL_JOURNAL"
        ):
            voucher_type = "JOURNAL"

        # Generate voucher number
        voucher_number = JournalService(self.db)._generate_voucher_number(
            voucher_type=voucher_type,
            entry_date=context.get("date") or datetime.utcnow().date()
        )
        journal = JournalEntry(
            company_id=company_id,
            date=context.get("date") or datetime.utcnow().date(),
            description=narration,
            reference_type=reference_type,
            reference_id=ref_id,
            reference_number=context.get("reference_no"),
            currency=currency,
            exchange_rate=exchange_rate,
            is_system_generated=True,

            # AUTO POST
            is_posted=False,
            posted_at=None,
            posted_by=None,

            fiscal_period_id=context.get("fiscal_period_id"),
            voucher_type=voucher_type,
            voucher_number=voucher_number,
        )
        self.db.add(journal)
        self.db.flush()
        logger.info(f"[JOURNAL-CREATED] id={journal.id} | ref={ref_id} | {narration}")

        # ── Add lines
        for line_data in journal_lines_data:
            line = JournalLine(
                journal_id=journal.id,
                account_id=line_data["account_id"],
                debit=line_data["debit"],
                credit=line_data["credit"],
                line_description=line_data["narration"],
                fiscal_period_id=context.get("fiscal_period_id"),
            )
            self.db.add(line)

        self.db.flush()
        logger.info(f"[LINES-PERSISTED] {len(journal_lines_data)} lines saved")

        self.db.flush()
        self.db.refresh(journal)

        # ── Post to GL
        try:
            # Force re-post if needed (important for cash auto-post)
            result = self.posting_service.post_journal(
                journal_id=journal.id,
                user_id=performed_by_id,
                user_name=performed_by_name
            )
            
            self.db.flush()
            
        except Exception as e:
            logger.exception(f"[POST-FAIL] Journal {journal.id}")
            raise

        # ── Final result
        return {
            "status": "posted",
            "event_code": event_code,
            "journal_id": journal.id,
            "narration": narration,
            "reference_id": ref_id,
            "total_debit": float(total_debit),
            "total_credit": float(total_credit),
            "line_count": len(journal_lines_data),
            **result
        }