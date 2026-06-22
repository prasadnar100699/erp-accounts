# backend/app/services/accounting/event_posting_service.py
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

    def resolve_account(
        self,
        mapping: AccountingEventMappingLine,
        context: Dict[str, Any]
    ) -> int:
        logger.debug(
            f"[RESOLVE] seq={mapping.sequence} | type={mapping.entry_type} | "
            f"dynamic={mapping.is_dynamic} | source={mapping.dynamic_source} | "
            f"mode={context.get('payment_mode_name')}"
        )

        # ── 1. Static mapping (fast path) ──────────────────────────────────────
        if mapping.account_id:
            acc = self.db.query(ChartOfAccount).get(mapping.account_id)
            if not acc:
                raise ValidationError(f"Static account ID {mapping.account_id} not found")
            if not acc.allow_posting:
                raise ValidationError(f"Static account {acc.code} ({acc.name}) is not postable")
            logger.info(f"[RESOLVE] ✓ Static → {acc.code} ({acc.id})")
            return mapping.account_id

        # ── 2. Dynamic mapping required ────────────────────────────────────────
        if not mapping.is_dynamic or not mapping.dynamic_source:
            raise ValidationError(f"Mapping seq {mapping.sequence} has no account_id and is not dynamic")

        source = mapping.dynamic_source.lower()
        mode_name = context.get("payment_mode_name", "").upper()

        # ── SPECIAL PRIORITY LOGIC FOR CUSTOMER_PAYMENT DEBIT (seq 10) ─────────
        if mapping.sequence == 10 and mapping.entry_type.upper() == "DEBIT" and "payment_mode_name" in context:
            if mode_name == "CASH":
                # CASH → ALWAYS use payment_mode_ledger
                mode_id = context.get("payment_mode_id")
                if not mode_id:
                    raise ValidationError("payment_mode_id required for CASH mode")

                mode = self.db.query(PaymentMode).filter_by(id=mode_id).first()
                if not mode:
                    raise ValidationError(f"Payment mode ID {mode_id} not found")

                if not mode.ledger_account_id:
                    raise ValidationError(
                        f"CASH mode '{mode.name}' has no ledger account mapped. "
                        "Configure in Accounting > Payment Mode Ledgers."
                    )

                acc = self.db.query(ChartOfAccount).get(mode.ledger_account_id)
                if not acc or not acc.allow_posting:
                    raise ValidationError(
                        f"Cash ledger account {mode.ledger_account_id} not found or not postable"
                    )

                logger.info(f"[RESOLVE] ✓ CASH forced → payment_mode_ledger {acc.code} ({acc.id})")
                return mode.ledger_account_id

            else:
                # Non-CASH → force bank_ledger
                bank_id = context.get("bank_id")
                if not bank_id:
                    raise ValidationError(
                        f"bank_id required for non-cash mode '{mode_name}' (seq {mapping.sequence})"
                    )

                mapping_record = self.db.query(BankLedgerMapping).filter_by(
                    bank_id=bank_id,
                    is_default=True
                ).first()

                if not mapping_record or not mapping_record.ledger_account_id:
                    raise ValidationError(f"No default ledger mapping for bank_id={bank_id}")

                acc_id = mapping_record.ledger_account_id
                acc = self.db.query(ChartOfAccount).get(acc_id)
                if not acc or not acc.allow_posting:
                    raise ValidationError(f"Bank mapped account {acc_id} not found or not postable")

                logger.info(f"[RESOLVE] ✓ Non-cash bank_ledger → {acc.code} ({acc.id})")
                return acc_id

        # ── Standard dynamic resolution for all other cases ─────────────────────
        if source == "bank_ledger":
            bank_id = context.get("bank_id")
            if not bank_id:
                raise ValidationError("bank_id required for bank_ledger resolution")

            mapping_record = self.db.query(BankLedgerMapping).filter_by(
                bank_id=bank_id,
                is_default=True
            ).first()

            if not mapping_record or not mapping_record.ledger_account_id:
                raise ValidationError(f"No default ledger mapping for bank_id={bank_id}")

            acc_id = mapping_record.ledger_account_id
            acc = self.db.query(ChartOfAccount).get(acc_id)
            if not acc or not acc.allow_posting:
                raise ValidationError(
                    f"Bank mapped account {acc_id} not found or not postable"
                )

            logger.info(f"[RESOLVE] ✓ bank_ledger → {acc.code} ({acc.id})")
            return acc_id

        if source == "payment_mode_ledger":
            mode_id = context.get("payment_mode_id")
            if not mode_id:
                raise ValidationError("payment_mode_id required for payment_mode_ledger")

            mode = self.db.query(PaymentMode).filter_by(id=mode_id).first()
            if not mode:
                raise ValidationError(f"Payment mode ID {mode_id} not found")

            if not mode.ledger_account_id:
                raise ValidationError(
                    f"Payment mode '{mode.name}' (ID {mode_id}) has no ledger account mapped. "
                    "Configure in Accounting > Payment Mode Ledgers."
                )

            acc = self.db.query(ChartOfAccount).get(mode.ledger_account_id)
            if not acc or not acc.allow_posting:
                raise ValidationError(
                    f"Ledger account {mode.ledger_account_id} not found or not postable"
                )

            logger.info(f"[RESOLVE] ✓ payment_mode '{mode.name}' → {acc.code} ({acc.id})")
            return mode.ledger_account_id

        if source == "customer_ledger":
            client_id = context.get("client_id")
            company_key = context.get("company_key") or "ABC"

            if not client_id:
                raise ValidationError("client_id required for customer_ledger")

            debtor = self.db.query(ARDebtorAccount).filter_by(
                client_id=client_id, company_key=company_key
            ).first()

            if not debtor or not debtor.ledger_account_id:
                logger.info(f"[AUTO-CREATE] Debtor + leaf account for client {client_id}")

                parent_ar = self.db.query(ChartOfAccount).filter_by(code="1200").first()
                if not parent_ar:
                    raise ValidationError("Parent AR control account (code '1200') not found")

                leaf_code = f"1200-{client_id:04d}"
                leaf_acc = self.db.query(ChartOfAccount).filter_by(code=leaf_code).first()

                if not leaf_acc:
                    leaf_acc = ChartOfAccount(
                        code=leaf_code,
                        name=f"Debtors - Client {client_id}",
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

                    logger.info(f"[LEAF CREATED] {leaf_code} (id={leaf_acc.id}) under 1200")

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
            if not acc:
                raise ValidationError(f"AR account {debtor.ledger_account_id} not found")

            if not acc.allow_posting:
                raise ValidationError(f"AR account {acc.code} ({acc.id}) is not postable")

            logger.info(f"[RESOLVE] ✓ customer_ledger → {acc.code} ({acc.id})")
            return debtor.ledger_account_id

        if source == "supplier_ledger":
            supplier_id = context.get("supplier_id")
            company_key = context.get("company_key") or "ABC"

            if not supplier_id:
                raise ValidationError("supplier_id required for supplier_ledger")

            ap_account = self.db.query(ChartOfAccount).filter(
                ChartOfAccount.code.like("21%"),
                ChartOfAccount.allow_posting == True,
                ChartOfAccount.is_active == True
            ).order_by(ChartOfAccount.code).first()

            if not ap_account:
                raise ValidationError("No postable AP control account (21xx) configured")

            logger.info(f"[RESOLVE] ✓ supplier_ledger (fallback) → {ap_account.code}")
            return ap_account.id

        raise ValidationError(
            f"Unsupported dynamic source '{mapping.dynamic_source}' "
            f"in mapping seq {mapping.sequence}"
        )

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

        All operations occur in the current session/transaction.
        Does NOT commit — outer caller must commit.

        Raises:
            HTTPException: On critical failures (e.g. event not found)
            ValidationError: On configuration or balance issues
        """
        logger.info(
            f"[EVENT START] {event_code} | ref={context.get('reference_id')} | "
            f"context_keys={list(context.keys())}"
        )

        # ── 1. Load event configuration ────────────────────────────────────────
        event = self.db.query(AccountingEvent).filter_by(
            event_code=event_code,
            is_active=True
        ).first()

        if not event:
            raise HTTPException(404, f"Event {event_code} not found or inactive")

        # ── 2. Load mapping lines ──────────────────────────────────────────────
        mappings = self.db.query(AccountingEventMappingLine).filter_by(
            event_id=event.id
        ).order_by(AccountingEventMappingLine.sequence).all()

        if not mappings:
            raise ValidationError(f"No mapping lines defined for event {event_code}")

        logger.info(f"[EVENT] {event.event_name} | {len(mappings)} mapping lines")

        # ── 3. Build journal lines ─────────────────────────────────────────────
        journal_lines_data = []
        total_debit = total_credit = Decimal("0")

        for idx, mapping in enumerate(mappings, 1):
            try:
                account_id = self.resolve_account(mapping, context)
                acc = self.db.query(ChartOfAccount).get(account_id)

                # Get amount from context
                field = mapping.source_field
                amount_raw = context.get(field, "0")
                amount = Decimal(str(amount_raw)) if amount_raw else Decimal("0")

                if amount <= 0:
                    logger.debug(f"Line {idx} skipped: amount=0 ({field})")
                    continue

                side = mapping.entry_type.upper()
                debit = amount if side == "DEBIT" else Decimal("0")
                credit = amount if side == "CREDIT" else Decimal("0")

                journal_lines_data.append({
                    "account_id": account_id,
                    "debit": debit,
                    "credit": credit,
                    "narration": mapping.description or event.event_name,
                })

                total_debit += debit
                total_credit += credit

                logger.debug(f"Line {idx}: {side} | {acc.code if acc else '??'} | {amount}")

            except Exception as e:
                logger.error(f"[EVENT] Failed at mapping seq {mapping.sequence}: {str(e)}")
                raise ValidationError(f"Mapping error (seq {mapping.sequence}): {str(e)}")

        # ── 4. Balance validation ──────────────────────────────────────────────
        if abs(total_debit - total_credit) > Decimal("0.01"):
            raise ValidationError(
                f"Event {event_code} unbalanced: Debit {total_debit} ≠ Credit {total_credit}"
            )

        if not journal_lines_data:
            raise ValidationError(f"No valid posting lines for event {event_code}")

        # ── 5. Prevent duplicate journals ──────────────────────────────────────
        reference_type = event_code
        reference_id = context.get("reference_id")

        if self.posting_service.check_duplicate_reference(reference_type, reference_id):
            existing = self.posting_service.get_existing_journal(reference_type, reference_id)
            logger.warning(f"[EVENT] Duplicate journal detected for {reference_type}#{reference_id}")
            return {
                "status": "duplicate",
                "journal_id": existing.id if existing else None,
                "message": "Journal already exists for this reference"
            }

        # ── 6. Create journal header ───────────────────────────────────────────
        narration = f"{event.event_name} - {context.get('reference_no', 'auto')}"
        journal = JournalEntry(
            company_id=company_id,
            date=context.get("date") or datetime.utcnow().date(),
            description=narration,
            reference_type=reference_type,
            reference_id=reference_id,
            reference_number=context.get("reference_no"),
            currency=currency,
            exchange_rate=exchange_rate,
            is_system_generated=True,
            is_posted=False,
        )
        self.db.add(journal)
        self.db.flush()  # Generate journal.id
        journal_id = journal.id

        logger.info(f"[EVENT] Journal created: ID={journal_id}")

        # ── 7. Add journal lines ───────────────────────────────────────────────
        for data in journal_lines_data:
            line = JournalLine(
                journal_id=journal_id,
                account_id=data["account_id"],
                debit=data["debit"],
                credit=data["credit"],
                line_description=data["narration"],
            )
            self.db.add(line)

        self.db.flush()  # Persist lines
        logger.info(f"[EVENT] {len(journal_lines_data)} journal lines added")

        # ── 8. Post to GL (same session — no commit here) ──────────────────────
        try:
            result = self.posting_service.post_journal(
                journal_id=journal_id,
                user_id=performed_by_id,
                user_name=performed_by_name
            )
            logger.info(f"[EVENT SUCCESS] GL posted: {result}")
        except Exception as e:
            logger.error(f"[EVENT FAIL] GL posting error: {str(e)}", exc_info=True)
            raise

        # ── 9. Final result ────────────────────────────────────────────────────
        return {
            "status": "posted",
            "event_code": event_code,
            "journal_id": journal_id,
            "narration": narration,
            "reference_id": reference_id,
            "total_debit": float(total_debit),
            "total_credit": float(total_credit),
            "line_count": len(journal_lines_data),
            **result  # includes gl_count, posted_at, etc.
        }