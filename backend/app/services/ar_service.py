# backend/app/services/ar_service.py
import os
import logging
from typing import List, Optional, Tuple, Dict, Any
import requests
from decimal import Decimal
from datetime import date, datetime, timedelta
from sqlalchemy.orm import Session
from sqlalchemy import func, text
from fastapi import HTTPException
from datetime import datetime, timedelta
from typing import Optional
import threading
from app.core.config import settings
from app.core.exceptions import ValidationError
# Models
from app.models.ar.ar_receipt import ARReceipt, ARAuditLog, ReceiptStatus, ReceiptMode, PaymentModeGroup
from app.models.ar.ar_invoice_state import ARInvoiceState
from app.models.ar.ar_receipt_allocation import ARReceiptAllocation
from app.models.ar.ar_unallocated_balance import ARUnallocatedBalance, BalanceType
from app.models.ar.ar_ledger import ARLedger, LedgerSourceType
from app.models.ar.ar_debtor_account import ARDebtorAccount
from app.models.ar.ar_receipt_payment_detail import ARReceiptPaymentDetail, ClearanceStatus
from app.models.ar.ar_adjustment import ARManualAdjustment
from app.models.accounting.payment_mode import PaymentMode
from app.models.bank_ledger_mapping import BankLedgerMapping
from app.models.accounting.chart_of_accounts import ChartOfAccount
# Schemas
from app.schemas.ar.receipt import (
    ReceiptResponse,
    InvoicePaymentStatus,
    ARAging,
)

# Repository & Services
from app.repositories.ar_repo import ARRepo
from app.services.ledger_service import fetch_general_ledger
from app.services.receipt_pdf_generator import ProfessionalReceiptGenerator
from app.services.accounting.event_posting_service import EventPostingService

# Exceptions
from app.core.exceptions import (
    ValidationError,
    RecordNotFoundError,
    StateTransitionError,
    AuthorizationError,
    ImmutabilityError,
)

# Utils
from app.utils.receipt import generate_receipt_no

# Fiscal Period Helper
from app.services.fiscal_period_helper import get_current_fiscal_period_id

logger = logging.getLogger(__name__)

# Thread-safe token cache
_sti_token_cache = {
    "token": None,
    "expires_at": None
}
_token_lock = threading.Lock()


def safe_int(value: Any, field_name: str = "value", required: bool = True, default: int | None = None) -> int:
    """Safely convert value to int. Raises ValidationError on failure."""
    if value in (None, "", "null", "undefined"):
        if not required and default is not None:
            return default
        raise ValidationError(f"{field_name} is required and cannot be empty")

    try:
        return int(value)
    except (ValueError, TypeError) as e:
        raise ValidationError(f"Invalid integer for {field_name}: {value!r} ({str(e)})")


def normalize_receipt_mode(raw_mode: str) -> str:
    """Normalize receipt mode strings to standard enum values."""
    if not raw_mode:
        raise ValidationError("receipt_mode is required")

    m = str(raw_mode).strip().upper().replace(" ", "_").replace("-", "_")

    if m in ("BANK_TRANSFER", "BANKTRANSFER", "NEFT", "RTGS", "IMPS", "SWIFT", "BANK", "TRANSFER"):
        return "BANK_TRANSFER"

    mapping = {
        "CASH": "CASH",
        "BY_CASH": "CASH",
        "UPI": "UPI",
        "CHEQUE": "CHEQUE",
        "CHECK": "CHEQUE",
        "DD": "DD",
        "DEMAND_DRAFT": "DD",
        "DEMANDDRAFT": "DD",
    }

    normalized = mapping.get(m)
    if normalized is None:
        raise ValidationError(
            f"Unsupported receipt_mode: '{raw_mode}'. "
            f"Allowed: CASH, BANK_TRANSFER, UPI, CHEQUE, DD"
        )

    return normalized


class PaymentModeGroup:
    IMMEDIATE_POST = {"CASH"}                     # Auto-confirm + post ledger immediately
    PENDING_APPROVAL = {"UPI", "BANK_TRANSFER", "CHEQUE", "DD"}
    REQUIRES_CLEARANCE = {"CHEQUE", "DD"}


class ARService:
    @staticmethod
    def _get_fiscal_period_for_date(db: Session, target_date: date, company_key: str = "ABC") -> Optional[int]:
        """
        Get the fiscal period ID for a given date based on the date range.
        Queries FiscalPeriod WHERE start_date <= target_date <= end_date.
        
        Args:
            db: Database session
            target_date: The date to find the fiscal period for
            company_key: Company identifier (default "ABC")
        
        Returns:
            The fiscal_period_id if found, else None
        """
        try:
            from app.models.masters.fiscal_period import FiscalPeriod
            
            # Ensure target_date is a date object
            if isinstance(target_date, str):
                target_date = datetime.strptime(target_date, "%Y-%m-%d").date()
            if isinstance(target_date, datetime):
                target_date = target_date.date()
            
            fiscal_period = db.query(FiscalPeriod).filter(
                FiscalPeriod.company_key == company_key,
                FiscalPeriod.start_date <= target_date,
                FiscalPeriod.end_date >= target_date
            ).first()
            
            if fiscal_period:
                logger.info(f"[FISCAL_PERIOD] Found FY {fiscal_period.year} (id={fiscal_period.id}) for date {target_date}")
                return fiscal_period.id
            
            logger.warning(f"[FISCAL_PERIOD_WARNING] No fiscal period found for {target_date} (company_key={company_key})")
            return None
        except Exception as e:
            logger.warning(f"Could not get fiscal period for date {target_date}: {e}")
            return None

    @staticmethod
    def sync_missing_invoices_and_clients(db, sales_db):
        """
            Lazily sync approved sales invoices and client master into AR tables.
            - For each approved invoice in sales_head, insert into ar_invoice_state if not exists.
            - For each client with an approved invoice, insert into ar_debtor_account if not exists.
            """
        logger = logging.getLogger("ar_sync")
            # 1. Get all approved invoices
        approved_invoices = sales_db.execute(
                text("""
                    SELECT sh.sales_inv_id, sh.sales_inv_no, sh.invoice_date, sh.final_amount, sh.client_id, sh.company_key, cm.credit_limit, cm.credit_period
                    FROM sales_head sh
                    INNER JOIN client_master cm ON sh.client_id = cm.client_id
                    WHERE sh.approval_status = 'APPROVED'
                """),
            ).fetchall()

            # 2. Sync ar_invoice_state
        for inv in approved_invoices:
                exists = db.query(ARInvoiceState).filter_by(source_invoice_id=inv.sales_inv_id).first()
                if not exists:
                    invoice_date = inv.invoice_date.date() if isinstance(inv.invoice_date, datetime) else inv.invoice_date or date.today()
                    due_date = invoice_date + timedelta(days=30)
                    final_amount = Decimal(str(inv.final_amount or 0))
                    ar_state = ARInvoiceState(
                        source_invoice_id=inv.sales_inv_id,
                        invoice_no=inv.sales_inv_no or f"INV-{inv.sales_inv_id}",
                        invoice_date=invoice_date,
                        due_date=due_date,
                        client_id=inv.client_id,
                        company_key=inv.company_key or "ABC",
                        invoice_amount=final_amount,
                        received_amount=Decimal("0"),
                        outstanding_amount=final_amount,
                        payment_status="UNPAID",
                        currency_code="USD",
                        exchange_rate=Decimal("1.000000"),
                        base_amount=final_amount,
                        base_outstanding=final_amount,
                        gl_posted=False,
                        notes="Synced from sales system"
                    )
                    db.add(ar_state)
                    logger.info(f"Created ARInvoiceState for invoice {inv.sales_inv_id}")

        db.flush()

            # 3. Sync ar_debtor_account
        client_ids = set((inv.client_id, inv.company_key) for inv in approved_invoices)
        for client_id, client_company_key in client_ids:
                exists = db.query(ARDebtorAccount).filter_by(client_id=client_id, company_key=client_company_key).first()
                if not exists:
                    # Find client master info
                    client_row = sales_db.execute(
                        text("""
                            SELECT client_id, client_name, credit_limit, credit_period FROM client_master WHERE client_id = :client_id
                        """), {"client_id": client_id}
                    ).fetchone()
                    # Safe conversion for credit_limit
                    raw_limit = client_row.credit_limit if client_row else None
                    try:
                        credit_limit = Decimal(str(raw_limit)) if raw_limit not in (None, "", "null", "undefined") else Decimal("0")
                    except Exception:
                        credit_limit = Decimal("0")

                    # Safe conversion for credit_period
                    raw_period = client_row.credit_period if client_row else None
                    try:
                        credit_period = int(raw_period) if raw_period not in (None, "", "null", "undefined") else 0
                    except Exception:
                        credit_period = 0
                    ar_account = ARDebtorAccount(
                        client_id=client_id,
                        company_key=client_company_key,
                        credit_limit=credit_limit,
                        credit_period=credit_period,
                        total_debit=Decimal("0"),
                        total_credit=Decimal("0"),
                        outstanding_amount=Decimal("0"),
                        advance_amount=Decimal("0"),
                        on_account_amount=Decimal("0"),
                        unallocated_amount=Decimal("0"),
                        status="ACTIVE",
                        ledger_account_id=None,
                    )
                    db.add(ar_account)
                    logger.info(f"Created ARDebtorAccount for client {client_id}")

        db.flush()
        logger.info("Lazy AR sync completed.")

    def __init__(self, db: Session, sales_db: Session):
        self.db = db
        self.sales_db = sales_db
        self.repo = ARRepo(db, sales_db)
        # self.ledger_service = LedgerService(db)
        # Use fetch_general_ledger(db, ...) directly where needed

    # ────────────────────────────────────────────────────────────────
    # SALES INVOICE → GL POSTING
    # ────────────────────────────────────────────────────────────────
    def post_sales_invoice_on_approval(
        self,
        sales_inv_id: int,
        sales_inv_no: str,
        client_id: int,
        invoice_date: date,
        final_amount: Decimal,
        final_total: Optional[Decimal] = None,
        tax_amount: Optional[Decimal] = None,
        company_key: str = "ABC",
        performed_by_id: int = 0,
        performed_by_name: str = "system",
        currency: str = "USD"
    ) -> Dict[str, Any]:
        """
        Post SALES_INVOICE event to GL after approval/sync.
        Uses EventPostingService.
        Updates ar_invoice_state.gl_posted = True on success.
        Returns dict with status, journal_id, message, error (if any).
        """
        try:
            # 1. Normalize & validate amounts
            final_amount_dec = Decimal(str(final_amount or 0))
            net_amount_dec = Decimal(str(final_total or final_amount or 0))
            tax_amount_dec = Decimal(str(tax_amount or 0))

            if final_amount_dec <= 0:
                raise ValidationError(f"final_amount must be > 0 (got {final_amount_dec})")

            logger.info(
                f"[SALES-INVOICE-POST] Starting for inv {sales_inv_no} (id={sales_inv_id}) | "
                f"client={client_id} | total={final_amount_dec}"
            )

            # 2. Build context exactly matching mapping source_field names
            context = {
                "reference_id": sales_inv_id,
                "reference_no": sales_inv_no,
                "date": invoice_date,
                "client_id": client_id,
                "company_key": company_key,
                "total_amount": final_amount_dec,      # seq 10 DEBIT customer_ledger
                "net_amount": net_amount_dec,          # seq 20 CREDIT sales
                "tax_amount": tax_amount_dec,          # seq 30 CREDIT output tax
                "narration": f"Sales Invoice {sales_inv_no} - Client {client_id}"
            }

            logger.debug(f"[SALES-CONTEXT] {context}")

            # 3. Post via EventPostingService
            posting_service = EventPostingService(self.db)

            result = posting_service.create_and_post_event_journal(
                event_code="SALES_INVOICE",
                context=context,
                company_id=1,
                currency=currency,
                exchange_rate=Decimal("1.0"),
                performed_by_id=performed_by_id,
                performed_by_name=performed_by_name
            )

            status = result.get("status", "unknown")

            if status == "duplicate":
                logger.warning(f"[DUPLICATE] SALES_INVOICE already posted for {sales_inv_no}")
                return {
                    "status": "duplicate",
                    "journal_id": result.get("journal_id"),
                    "message": "Journal already exists - skipping"
                }

            if status != "posted":
                logger.error(f"[POST-FAIL] Unexpected status '{status}' for {sales_inv_no}")
                return {
                    "status": "error",
                    "message": f"Posting failed with status: {status}",
                    "error": result
                }

            # 4. Success → update gl_posted flag
            journal_id = result.get("journal_id")
            ar_state = self.db.query(ARInvoiceState).filter_by(
                source_invoice_id=sales_inv_id
            ).first()

            if ar_state:
                ar_state.gl_posted = True
                self.db.flush()
                logger.info(f"[GL-POSTED] Updated ar_invoice_state id={ar_state.invoice_state_id} → gl_posted=True")
            else:
                logger.warning(f"[WARNING] No ARInvoiceState found for sales_inv_id={sales_inv_id}")

            return {
                "status": "posted",
                "journal_id": journal_id,
                "message": f"Successfully posted journal {journal_id} for invoice {sales_inv_no}",
                "debit_total": float(result.get("total_debit", 0)),
                "credit_total": float(result.get("total_credit", 0)),
                "line_count": result.get("line_count", 0)
            }

        except ValidationError as ve:
            logger.error(f"[VALIDATION-ERROR] {str(ve)}")
            return {"status": "error", "message": str(ve), "error": str(ve)}

        except Exception as e:
            logger.exception("❌ ERROR AFTER GL POST - THIS CAUSES ROLLBACK")
            raise
            logger.exception(f"[UNEXPECTED-ERROR] Posting SALES_INVOICE failed for {sales_inv_no}")
            return {
                "status": "error",
                "message": "Failed to post GL entry",
                "error": f"{type(e).__name__}: {str(e)}"
            }

    def _resolve_receipt_debit_account(
        self,
        mode_name: str,
        bank_id: Optional[int],
        payload: Dict[str, Any]
    ) -> int:
        """
        Core logic: Decide which account to debit (Dr) for this receipt.
        
        Rules:
        1. If payment mode is mapped to a **postable leaf account** → use it
        2. Otherwise → must have bank selected → use the mapped account from bank_ledger_mapping
        3. Raise clear error if neither is possible
        """

        mode = self.db.query(PaymentMode).filter(
            PaymentMode.name.ilike(mode_name),
            PaymentMode.is_active == True
        ).first()

        NON_CASH_MODES = ["CHEQUE", "DD", "UPI", "BANK_TRANSFER", "NEFT", "RTGS", "IMPS"]
        if mode_name == "CASH":
            # For CASH, use payment_mode.ledger_account_id only
            if not mode or not mode.ledger_account_id:
                raise ValidationError(
                    "CASH payment mode is not mapped to a postable ledger account. "
                    "Please configure the Cash in Hand ledger in Payment Modes."
                )
            acc = self.db.query(ChartOfAccount).get(mode.ledger_account_id)
            if not acc or not acc.allow_posting:
                raise ValidationError(
                    f"Cash ledger account {getattr(acc, 'code', '?')} ({getattr(acc, 'name', '?')}) is not postable"
                )
            logger.info(
                f"[DEBIT RESOLVE] Using CASH ledger: {acc.code} - {acc.name} (ID {acc.id})"
            )
            return mode.ledger_account_id

        if mode_name in NON_CASH_MODES:
            if not bank_id:
                raise ValidationError(
                    f"Payment mode '{mode_name}' requires bank selection. "
                    "Please select a bank and ensure it has a ledger mapping."
                )
            mapping = self.db.query(BankLedgerMapping).filter(
                BankLedgerMapping.bank_id == bank_id,
                BankLedgerMapping.is_default == True
            ).first()
            if not mapping or not mapping.ledger_account_id:
                raise ValidationError(
                    f"No default ledger mapping found for bank ID {bank_id}. "
                    "Please configure bank ledger mapping in Accounting > Banks."
                )
            acc = self.db.query(ChartOfAccount).get(mapping.ledger_account_id)
            if not acc or not acc.allow_posting:
                raise ValidationError(
                    f"Bank ledger account {getattr(acc, 'code', '?')} ({getattr(acc, 'name', '?')}) is not postable"
                )
            logger.info(
                f"[DEBIT RESOLVE] Using bank ledger mapping for {mode_name}: {acc.code} - {acc.name} (ID {acc.id})"
            )
            return mapping.ledger_account_id

        # Fallback: use payment mode ledger if available and postable
        if mode and mode.ledger_account_id:
            acc = self.db.query(ChartOfAccount).get(mode.ledger_account_id)
            if acc and acc.allow_posting:
                logger.info(
                    f"[DEBIT RESOLVE] Using direct postable ledger from mode '{mode_name}': "
                    f"{acc.code} - {acc.name} (ID {acc.id})"
                )
                return mode.ledger_account_id

        raise ValidationError(
            f"Payment mode '{mode_name}' is not mapped to a postable ledger account or bank mapping."
        )

    # ────────────────────────────────────────────────────────────────
    # Legacy / Testing: Always creates CONFIRMED receipt (cash/debug)
    # ────────────────────────────────────────────────────────────────
    def receive_payment_direct(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        """
        Legacy / direct CONFIRMED receipt creation method (used for cash/testing or auto-post modes).
        """
        # ── 1. Required field validation ───────────────────────────────────────
        required_fields = ["client_id", "receipt_date", "receipt_amount", "receipt_mode", "payment_type"]
        for field in required_fields:
            if payload.get(field) in (None, "", "null", "undefined"):
                raise ValidationError(f"{field} is required")

        # ── 2. Parse & normalize inputs ────────────────────────────────────────
        try:
            client_id = safe_int(payload["client_id"], "client_id")
            company_key = payload.get("company_key", "ABC")
            receipt_date_str = payload["receipt_date"]
            receipt_date = date.fromisoformat(receipt_date_str) if isinstance(receipt_date_str, str) else receipt_date_str
            receipt_amount = Decimal(str(payload["receipt_amount"]))
            payment_type = str(payload["payment_type"]).upper().strip()
            raw_mode = str(payload["receipt_mode"]).strip()
            mode_str = normalize_receipt_mode(raw_mode)
            receipt_mode_enum = ReceiptMode(mode_str)

            bank_id = payload.get("bank_id")
            reference_no = payload.get("bank_reference") or payload.get("transaction_id") or payload.get("cheque_number") or payload.get("dd_number")
        except Exception as e:
            raise ValidationError(f"Invalid input format: {str(e)}")

        if receipt_amount <= Decimal("0"):
            raise ValidationError("receipt_amount must be positive")

        if payment_type not in ["AGAINST_INVOICE", "ON_ACCOUNT", "ADVANCE"]:
            raise ValidationError(f"Invalid payment_type: {payment_type}")

        # ── 3. Determine if bank is required ───────────────────────────────────
        NON_CASH_MODES = {"CHEQUE", "DD", "UPI", "BANK_TRANSFER", "NEFT", "RTGS", "IMPS"}
        requires_bank = mode_str in NON_CASH_MODES

        if requires_bank and not bank_id:
            raise ValidationError(
                f"Payment mode '{mode_str}' requires bank selection. "
                "Please provide bank_id in payload."
            )

        # ── 4. Start transaction ───────────────────────────────────────────────
        receipt_id = None
        receipt_no = None
        allocated = Decimal("0")
        unallocated = Decimal("0")
        
        # Determine if receipt requires approval based on payment mode
        is_non_cash = mode_str in PaymentModeGroup.PENDING_APPROVAL
        should_skip_gl_posting = is_non_cash

        try:
            with self.db.begin():
                # Generate receipt number
                receipt_no = generate_receipt_no(self.db)

                # Determine fiscal period based on receipt date
                fiscal_period_id = ARService._get_fiscal_period_for_date(
                    self.db, target_date=receipt_date, company_key=company_key
                )

                # Create main receipt record
                # For CASH: auto-confirm and post to GL
                # For non-cash (CHEQUE, DD, etc): require approval before GL posting
                receipt = ARReceipt(
                    client_id=client_id,
                    company_key=company_key,
                    receipt_date=receipt_date,
                    receipt_no=receipt_no,
                    receipt_amount=receipt_amount,
                    receipt_mode=receipt_mode_enum,
                    bank_reference=reference_no,
                    bank_id=bank_id,
                    remarks=payload.get("remarks", ""),
                    receipt_status=ReceiptStatus.RECEIPT_CREATED if is_non_cash else ReceiptStatus.RECEIPT_CONFIRMED,
                    snapshot_locked=True,
                    created_by=payload.get("created_by", "system"),
                    currency_code="INR",
                    exchange_rate=Decimal("1.000000"),
                    base_amount=receipt_amount,
                    fiscal_period_id=fiscal_period_id,
                )
                self.db.add(receipt)
                self.db.flush()

                receipt_id = receipt.receipt_id

                # Create payment detail record
                detail = self._create_and_validate_payment_detail(
                    receipt_id=receipt_id,
                    mode=mode_str
                )
                self.db.add(detail)

                # Handle invoice allocation (if AGAINST_INVOICE)
                sales_invoice_ids: List[str] = []
                if payment_type == "AGAINST_INVOICE":
                    invoice_ids_raw = payload.get("invoice_ids", [])
                    if not invoice_ids_raw:
                        raise ValidationError("invoice_ids required for AGAINST_INVOICE")
                    sales_invoice_ids = [
                        str(iid).strip()
                        for iid in invoice_ids_raw
                        if str(iid).strip() and str(iid).strip().lower() != "none"
                    ]
                    if not sales_invoice_ids:
                        raise ValidationError("Valid invoice_ids required for AGAINST_INVOICE")

                # Pass client_id and company_key to the helper method
                allocated, unallocated = self._perform_allocation_and_posting(
                    receipt=receipt,
                    payload=payload,
                    receipt_date=receipt_date,
                    amount=receipt_amount,
                    payment_type=payment_type,
                    sales_invoice_ids=sales_invoice_ids,
                    client_id=client_id,
                    company_key=company_key,
                    mode_str=mode_str,
                    receipt_mode_value=receipt.receipt_mode.value
                )

                # Audit log
                if not is_non_cash:
                    self._log_audit(
                        receipt_id=receipt_id,
                        action="RECEIPT_AUTO_CONFIRMED",
                        entity_type="RECEIPT",
                        entity_id=receipt_id,
                        performed_by=receipt.created_by,
                        change_description=f"Direct confirmed {payment_type} via {mode_str} - {receipt_amount}"
                    )
                else:
                    self._log_audit(
                        receipt_id=receipt_id,
                        action="RECEIPT_CREATED_PENDING_APPROVAL",
                        entity_type="RECEIPT",
                        entity_id=receipt_id,
                        performed_by=receipt.created_by,
                        change_description=f"Receipt created (pending approval) - {payment_type} via {mode_str} - {receipt_amount}"
                    )

                if not should_skip_gl_posting:
                    logger.info(f"[TX SUCCESS] Receipt {receipt_no} (ID {receipt_id}) fully processed with GL")
                else:
                    logger.info(f"[TX SUCCESS] Receipt {receipt_no} (ID {receipt_id}) created and pending approval")

            # ── Recompute debtor account summary (OUTSIDE main transaction) ──────────
            self._recompute_debtor_summary(client_id, company_key, receipt_date)
            self.db.commit()  # ← CRITICAL: Persist debtor summary changes
            logger.debug("[POST-TX] Debtor summary recomputed and committed")

            return {
                "status": "pending_approval" if is_non_cash else "confirmed",
                "receipt_id": receipt_id,
                "receipt_no": receipt_no,
                "amount": float(receipt_amount),
                "allocated": float(allocated),
                "unallocated": float(unallocated),
                "message": f"Payment recorded. Receipt: {receipt_no} - {'Pending approval' if is_non_cash else 'Confirmed'}"
            }

        except Exception as e:
            logger.exception("receive_payment_direct failed")
            raise


    # ────────────────────────────────────────────────────────────────
    # Main production endpoint
    # ────────────────────────────────────────────────────────────────
    def receive_payment(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        """Main receipt creation method with improved payment_type handling."""
        # Required Validation
        required = ["client_id", "receipt_date", "receipt_amount", "receipt_mode"]
        for f in required:
            if payload.get(f) in (None, "", "null"):
                raise ValidationError(f"{f} is required")
    
        client_id = safe_int(payload["client_id"], "client_id")
        company_key = payload.get("company_key", "ABC")
        receipt_date_raw = payload["receipt_date"]
        receipt_date = date.fromisoformat(receipt_date_raw) if isinstance(receipt_date_raw, str) else receipt_date_raw
        receipt_amount = Decimal(str(payload["receipt_amount"]))
        raw_mode = payload["receipt_mode"]
    
        # === CRITICAL FIX: Smart payment_type detection ===
        payment_type = str(payload.get("payment_type", "AGAINST_INVOICE")).upper().strip()
        invoice_ids_raw = payload.get("invoice_ids", []) or []
        has_invoices = any(str(i).strip() and str(i).strip().lower() != "none" for i in invoice_ids_raw)
    
        if has_invoices:
            payment_type = "AGAINST_INVOICE"
    
        mode_str = normalize_receipt_mode(raw_mode)
        receipt_mode = ReceiptMode(mode_str)
    
        if receipt_amount <= 0:
            raise ValidationError("receipt_amount must be positive")
        if payment_type not in ["AGAINST_INVOICE", "ON_ACCOUNT", "ADVANCE"]:
            raise ValidationError(f"Invalid payment_type: {payment_type}")
    
        # Bank Mapping
        bank_id_raw = payload.get("bank_id")
        bank_id = None
        bank_account_id = None
        if bank_id_raw is not None:
            try:
                bank_id = int(bank_id_raw)
                mapping = self.db.query(BankLedgerMapping).filter_by(bank_id=bank_id, is_default=True).first()
                bank_account_id = mapping.ledger_account_id if mapping and mapping.ledger_account_id else bank_id
            except (TypeError, ValueError):
                raise ValidationError(f"Invalid bank_id: {bank_id_raw}")
    
        receipt_no = generate_receipt_no(self.db)
        is_immediate = mode_str in PaymentModeGroup.IMMEDIATE_POST
    
        # Fiscal Period
        current_fy_id = ARService._get_fiscal_period_for_date(self.db, receipt_date, company_key)
        if not current_fy_id:
            from app.services.fiscal_period_helper import get_current_fiscal_period_id
            current_fy_id = get_current_fiscal_period_id(self.db, company_key)
    
        # Create Receipt
        receipt = ARReceipt(
            client_id=client_id,
            company_key=company_key,
            receipt_date=receipt_date,
            receipt_no=receipt_no,
            receipt_amount=receipt_amount,
            receipt_mode=receipt_mode,
            bank_reference=payload.get("bank_reference"),
            bank_account_id=bank_account_id,
            bank_id=bank_id,
            bank_name=payload.get("bank_name"),
            remarks=payload.get("remarks"),
            receipt_status=ReceiptStatus.RECEIPT_CONFIRMED if is_immediate else ReceiptStatus.RECEIPT_CREATED,
            snapshot_locked=is_immediate,
            created_by=payload.get("created_by", "system"),
            created_by_id=payload.get("created_by_id"),
            currency_code="INR",
            exchange_rate=Decimal("1.000000"),
            base_amount=receipt_amount,
            fiscal_period_id=current_fy_id
        )
        self.db.add(receipt)
        self.db.flush()
        receipt_id = receipt.receipt_id
        created_by_cached = receipt.created_by
    
        # Payment Detail
        detail = self._create_and_validate_payment_detail(
            receipt_id=receipt.receipt_id, mode=mode_str, payload=payload
        )
        self.db.add(detail)
    
        # Prepare invoice IDs
        sales_invoice_ids = [
            str(i).strip()
            for i in invoice_ids_raw
            if str(i).strip() and str(i).strip().lower() != "none"
        ]
    
        allocated = Decimal("0")
        unallocated = Decimal("0")
    
        # ============================================================
        # IMMEDIATE (CASH) FLOW
        # ============================================================
        if is_immediate:
            allocated, unallocated = self._perform_allocation_and_posting(
                receipt=receipt,
                payload=payload,
                receipt_date=receipt_date,
                amount=receipt_amount,
                payment_type=payment_type,
                sales_invoice_ids=sales_invoice_ids,
                client_id=client_id,
                company_key=company_key,
                mode_str=mode_str,
                receipt_mode_value=receipt.receipt_mode.value
            )
    
            # === STI Trigger (Immediate Flow) ===
            logger.info(
                f"[STI DEBUG] payment_type={payment_type} "
                f"invoice_ids={payload.get('invoice_ids')} "
                f"allocated={allocated}"
            )
    
            if payment_type == "AGAINST_INVOICE":
                invoice_ids = payload.get("invoice_ids", [])
    
                for invoice_id in invoice_ids:
                    logger.info(f"[STI DEBUG] Processing invoice_id={invoice_id}")
    
                    # <<< FIX #2: use source_invoice_id, not invoice_state_id
                    invoice = (
                        self.db.query(ARInvoiceState)
                        .filter(
                            ARInvoiceState.source_invoice_id == int(invoice_id)
                        )
                        .first()
                    )
    
                    if not invoice:
                        logger.warning(
                            f"[STI DEBUG] Invoice not found for source_invoice_id={invoice_id}"
                        )
                        continue
    
                    logger.info(
                        f"[STI DEBUG] Found invoice "
                        f"invoice_state_id={invoice.invoice_state_id} "
                        f"sales_inv_id={invoice.source_invoice_id} "
                        f"payment_status={invoice.payment_status}"
                    )
    
                    if invoice.payment_status in ["PARTIAL_PAID", "PAID", "PARTIALLY_PAID"]:
                        logger.info(
                            f"[STI DEBUG] Calling STI API "
                            f"sales_inv_id={invoice.source_invoice_id}"
                        )
                        # <<< FIX #1: [STI ENTRY] log is now inside trigger_sti_generation()
                        sti_result = self.trigger_sti_generation(
                            sales_inv_id=invoice.source_invoice_id,
                            paid_amount=allocated,
                            payment_status=invoice.payment_status,
                            auth_token=payload.get("auth_token")
                        )
                        logger.info(f"[STI RESULT] {sti_result}")
                    else:
                        logger.warning(
                            f"[STI SKIPPED] sales_inv_id={invoice.source_invoice_id} "
                            f"payment_status={invoice.payment_status}"
                        )
    
            # GL POSTING
            posting_service = EventPostingService(self.db)
            context: Dict[str, Any] = {
                "client_id": client_id,
                "company_key": company_key,
                "payment_mode": raw_mode,
                "payment_mode_name": mode_str,
                "receipt_amount": receipt_amount,
                "allocated_amount": allocated,
                "unallocated_amount": unallocated,
                "reference_id": receipt_id,
                "reference_no": receipt_no,
                "date": receipt_date,
                "narration": f"Receipt {receipt_no} - {payment_type} - {mode_str}",
                "fiscal_period_id": current_fy_id,
            }
    
            debit_account_id = self._resolve_receipt_debit_account(
                mode_name=mode_str, bank_id=bank_id, payload=payload
            )
            context["debit_account_id"] = debit_account_id
            if bank_id:
                context["bank_id"] = bank_id
    
            if mode_str == "CASH":
                context["payment_mode_id"] = self._get_payment_mode_id(mode_str)
    
            journal_result = posting_service.create_and_post_event_journal(
                event_code="CUSTOMER_PAYMENT",
                context=context,
                company_id=1,
                currency="INR",
                exchange_rate=Decimal("1.0"),
                performed_by_id=0,
                performed_by_name=created_by_cached or "system"
            )
    
            if hasattr(receipt, "gl_journal_entry_id"):
                receipt.gl_journal_entry_id = journal_result.get("journal_id")
    
            audit_action = "RECEIPT_AUTO_CONFIRMED"
            status_msg = "confirmed"
    
        # ============================================================
        # NON-IMMEDIATE (Non-cash / Pending Approval) FLOW
        # ============================================================
        else:
            allocated, unallocated = self._perform_allocation_and_posting_no_post(
                receipt=receipt,
                payload=payload,
                receipt_date=receipt_date,
                amount=receipt_amount,
                payment_type=payment_type,
                sales_invoice_ids=sales_invoice_ids
            )
            self._recompute_debtor_summary(client_id, company_key, receipt_date)
    
            # === STI Trigger (Non-cash Flow) ===
            logger.info(
                f"[STI DEBUG] NON-CASH FLOW | "
                f"payment_type={payment_type} | "
                f"invoice_ids={payload.get('invoice_ids')} | "
                f"allocated={allocated}"
            )
    
            if payment_type == "AGAINST_INVOICE":
                invoice_ids = payload.get("invoice_ids", [])
    
                for invoice_id in invoice_ids:
                    logger.info(f"[STI DEBUG] Processing invoice_id={invoice_id}")
    
                    # <<< FIX #2: use source_invoice_id, not invoice_state_id
                    invoice = (
                        self.db.query(ARInvoiceState)
                        .filter(
                            ARInvoiceState.source_invoice_id == int(invoice_id)
                        )
                        .first()
                    )
    
                    if not invoice:
                        logger.warning(
                            f"[STI DEBUG] Invoice not found for source_invoice_id={invoice_id}"
                        )
                        continue
    
                    logger.info(
                        f"[STI DEBUG] Found invoice | "
                        f"invoice_state_id={invoice.invoice_state_id} | "
                        f"sales_inv_id={invoice.source_invoice_id} | "
                        f"payment_status={invoice.payment_status}"
                    )
    
                    if invoice.payment_status in ["PARTIAL_PAID", "PAID", "PARTIALLY_PAID"]:
                        logger.info(
                            f"[STI DEBUG] Calling STI API | "
                            f"sales_inv_id={invoice.source_invoice_id}"
                        )
                        # <<< FIX #1: [STI ENTRY] log is now inside trigger_sti_generation()
                        sti_result = self.trigger_sti_generation(
                            sales_inv_id=invoice.source_invoice_id,
                            paid_amount=allocated,
                            payment_status=invoice.payment_status,
                            auth_token=payload.get("auth_token")
                        )
                        logger.info(f"[STI RESULT] {sti_result}")
                    else:
                        logger.warning(
                            f"[STI SKIPPED] sales_inv_id={invoice.source_invoice_id} "
                            f"payment_status={invoice.payment_status}"
                        )
    
            self._recompute_debtor_summary(client_id, company_key, receipt_date)
    
            audit_action = "RECEIPT_CREATED_PENDING_APPROVAL"
            status_msg = "pending_approval"
    
        self.db.flush()
    
        self._log_audit(
            receipt_id,
            "RECEIPT_AUTO_CONFIRMED" if is_immediate else "RECEIPT_CREATED_PENDING_APPROVAL",
            "RECEIPT",
            receipt_id,
            created_by_cached,
            change_description=f"Receipt created ({payment_type}) via {mode_str} - {receipt_amount}"
        )
    
        return {
            "status": "confirmed" if is_immediate else "pending_approval",
            "receipt_id": receipt_id,
            "receipt_no": receipt_no,
            "amount": float(receipt_amount),
            "allocated": float(allocated),
            "unallocated": float(unallocated),
            "message": f"Receipt {receipt_no} recorded as {payment_type}"
        }

    # ────────────────────────────────────────────────────────────────
    # Approve pending receipt → confirm + post GL
    # ────────────────────────────────────────────────────────────────
    def approve_receipt(self, receipt_id: int, approved_by: str) -> ARReceipt:
        """
        Approve a pending receipt (non-cash payment modes)
        and post to GL.

        Used for:
        - UPI
        - Bank Transfer
        - Cheque
        - DD

        Flow:
        RECEIPT_CREATED → RECEIPT_CONFIRMED → GL POSTING
        """

        try:

            receipt = (
                self.db.query(ARReceipt)
                .filter_by(receipt_id=receipt_id)
                .first()
            )

            if not receipt:
                raise RecordNotFoundError(
                    f"Receipt {receipt_id} not found"
                )

            # ─────────────────────────────────────────────
            # Validate State
            # ─────────────────────────────────────────────

            if receipt.receipt_status != ReceiptStatus.RECEIPT_CREATED:
                raise StateTransitionError(
                    "Only RECEIPT_CREATED can be approved"
                )

            mode_str = (
                receipt.receipt_mode.value
                if hasattr(receipt.receipt_mode, "value")
                else str(receipt.receipt_mode)
            ).upper().strip()

            if mode_str not in PaymentModeGroup.PENDING_APPROVAL:
                raise StateTransitionError(
                    f"{mode_str} mode does not require approval"
                )

            # ─────────────────────────────────────────────
            # Cache Values
            # ─────────────────────────────────────────────

            receipt_id_cached = receipt.receipt_id
            client_id = receipt.client_id
            company_key = receipt.company_key
            receipt_date = receipt.receipt_date
            receipt_amount = Decimal(str(receipt.receipt_amount or 0))
            receipt_no = receipt.receipt_no
            bank_id = receipt.bank_id

            logger.info(
                f"[RECEIPT APPROVAL START] "
                f"receipt={receipt_no} | "
                f"mode={mode_str} | "
                f"amount={receipt_amount}"
            )

            # ─────────────────────────────────────────────
            # Allocation / Posting Context
            # ─────────────────────────────────────────────

            payment_type = "ON_ACCOUNT"
            sales_invoice_ids: List[str] = []

            payload = {
                "bank_id": bank_id
            } if bank_id else {}

            allocated, unallocated = (
                self._perform_allocation_and_posting(
                    receipt=receipt,
                    payload=payload,
                    receipt_date=receipt_date,
                    amount=receipt_amount,
                    payment_type=payment_type,
                    sales_invoice_ids=sales_invoice_ids,
                    client_id=client_id,
                    company_key=company_key,
                    mode_str=mode_str,
                    receipt_mode_value=mode_str
                )
            )

            # ─────────────────────────────────────────────
            # Update Receipt Status
            # ─────────────────────────────────────────────

            receipt.receipt_status = ReceiptStatus.RECEIPT_CONFIRMED
            receipt.snapshot_locked = True
            receipt.confirmed_by = approved_by
            receipt.confirmed_at = datetime.utcnow()

            # ─────────────────────────────────────────────
            # GL Posting
            # ─────────────────────────────────────────────

            posting_service = EventPostingService(self.db)

            context: Dict[str, Any] = {
                "client_id": client_id,
                "company_key": company_key,
                "payment_mode_name": mode_str,
                "receipt_amount": receipt_amount,
                "allocated_amount": allocated,
                "unallocated_amount": unallocated,
                "reference_id": receipt_id_cached,
                "reference_no": receipt_no,
                "date": receipt_date,
                "narration": (
                    f"Receipt {receipt_no} - "
                    f"{payment_type} - "
                    f"{mode_str} (Approved)"
                ),
                "fiscal_period_id": receipt.fiscal_period_id,
            }

            # ─────────────────────────────────────────────
            # Customer Ledger
            # ─────────────────────────────────────────────

            debtor_account = (
                self.db.query(ARDebtorAccount)
                .filter_by(
                    client_id=client_id,
                    company_key=company_key
                )
                .first()
            )

            if debtor_account and debtor_account.ledger_account_id:
                context["customer_ledger"] = (
                    debtor_account.ledger_account_id
                )

            # ─────────────────────────────────────────────
            # Bank Ledger
            # ─────────────────────────────────────────────

            if bank_id:

                context["bank_id"] = bank_id

                bank_mapping = (
                    self.db.query(BankLedgerMapping)
                    .filter_by(
                        bank_id=bank_id,
                        is_default=True
                    )
                    .first()
                )

                if bank_mapping and bank_mapping.ledger_account_id:
                    context["bank_ledger"] = (
                        bank_mapping.ledger_account_id
                    )

            # ─────────────────────────────────────────────
            # Debit Account Resolution
            # ─────────────────────────────────────────────

            debit_account_id = self._resolve_receipt_debit_account(
                mode_name=mode_str,
                bank_id=bank_id,
                payload=payload
            )

            context["debit_account_id"] = debit_account_id

            # ─────────────────────────────────────────────
            # Create + Post Journal
            # ─────────────────────────────────────────────

            journal_result = (
                posting_service.create_and_post_event_journal(
                    event_code="CUSTOMER_PAYMENT",
                    context=context,
                    company_id=1,
                    currency="INR",
                    exchange_rate=Decimal("1.0"),
                    performed_by_id=0,
                    performed_by_name=approved_by or "system"
                )
            )

            receipt.journal_id = journal_result["journal_id"]

            logger.info(
                f"[GL SUCCESS] "
                f"Receipt {receipt_no} posted "
                f"→ Journal {journal_result['journal_id']}"
            )

            # ─────────────────────────────────────────────
            # Recompute Debtor Summary
            # ─────────────────────────────────────────────

            self._recompute_debtor_summary(
                client_id,
                company_key,
                receipt_date
            )

            self.db.flush()

            # ─────────────────────────────────────────────
            # Audit Log
            # ─────────────────────────────────────────────

            self._log_audit(
                receipt_id_cached,
                "RECEIPT_APPROVED",
                "RECEIPT",
                receipt_id_cached,
                approved_by,
                change_description=(
                    f"Receipt approved and GL posted "
                    f"- {receipt_amount}"
                )
            )

            # ─────────────────────────────────────────────
            # Commit Transaction
            # ─────────────────────────────────────────────

            self.db.commit()

            logger.info(
                f"[APPROVAL SUCCESS] "
                f"Receipt {receipt_no} "
                f"(ID {receipt_id}) approved successfully"
            )

            return receipt

        except Exception as e:

            self.db.rollback()

            logger.error(
                f"[APPROVAL FAILED] "
                f"receipt_id={receipt_id} | "
                f"error={str(e)}",
                exc_info=True
            )

            raise

    # ────────────────────────────────────────────────────────────────
    # Reject pending receipt
    # ────────────────────────────────────────────────────────────────
    def reject_receipt(self, receipt_id: int, rejected_by: str, reason: str) -> ARReceipt:
        receipt = self.db.query(ARReceipt).filter_by(receipt_id=receipt_id).first()
        if not receipt:
            raise RecordNotFoundError(f"Receipt {receipt_id} not found")
        if receipt.receipt_status != ReceiptStatus.RECEIPT_CREATED:
            raise StateTransitionError("Only pending receipts can be rejected")
        
        receipt.receipt_status = ReceiptStatus.RECEIPT_REVERSED  # ya ReceiptStatus.RECEIPT_REJECTED agar naya enum add kiya
        
        self._log_audit(
            receipt.receipt_id,
            "RECEIPT_REJECTED",
            "RECEIPT",
            receipt.receipt_id,
            rejected_by,
            change_description=f"Rejected: {reason}"
        )
        
        self.db.commit()
        return receipt

    # ────────────────────────────────────────────────────────────────
    # Confirm a pending receipt (state transition only)
    # ────────────────────────────────────────────────────────────────
    def confirm_receipt(
        self,
        receipt_id: int,
        request: Any = None,
        confirmed_by: str = "system",
        current_user_roles: list = None,
        ip_address: Optional[str] = None
    ) -> ARReceipt:
        """
        Confirm a receipt that is in RECEIPT_CREATED state.
        This is essentially the same as approve_receipt.
        """
        if current_user_roles is None:
            current_user_roles = ["ACCOUNTANT"]

        with self.db.begin():
            receipt = self.db.query(ARReceipt).filter_by(receipt_id=receipt_id).first()
            if not receipt:
                raise RecordNotFoundError(f"Receipt {receipt_id} not found")

            if receipt.receipt_status != ReceiptStatus.RECEIPT_CREATED:
                raise StateTransitionError(f"Only RECEIPT_CREATED can be confirmed, current status: {receipt.receipt_status}")

            receipt_id_cached = receipt.receipt_id
            client_id = receipt.client_id
            company_key = receipt.company_key
            receipt_date = receipt.receipt_date
            receipt_amount = receipt.receipt_amount
            mode_str = receipt.receipt_mode.value
            bank_id = receipt.bank_id

            # Load payment type from database or use default
            # For now, assume ON_ACCOUNT if not stored
            payment_type = getattr(receipt, 'payment_type', 'ON_ACCOUNT') or 'ON_ACCOUNT'
            sales_invoice_ids: List[str] = []

            # Inside confirm_receipt()
            allocated, unallocated = self._perform_allocation_and_posting(
                receipt=receipt,
                payload={"bank_id": bank_id},
                receipt_date=receipt_date,
                amount=receipt_amount,
                payment_type=payment_type,
                sales_invoice_ids=sales_invoice_ids,
                client_id=client_id,
                company_key=company_key,
                mode_str=mode_str,
                receipt_mode_value=receipt.receipt_mode.value
            )

            receipt.receipt_status = ReceiptStatus.RECEIPT_CONFIRMED
            receipt.snapshot_locked = True
            receipt.confirmed_by = confirmed_by
            receipt.confirmed_at = datetime.utcnow()

            self._recompute_debtor_summary(client_id, company_key, receipt_date)
            self.db.flush()  # ← Ensure debtor summary is persisted within transaction

            self._log_audit(
                receipt_id_cached,
                "RECEIPT_CONFIRMED",
                "RECEIPT",
                receipt_id_cached,
                confirmed_by,
                change_description=f"Receipt confirmed - {receipt_amount}"
            )

            return receipt

    # ────────────────────────────────────────────────────────────────
    # Allocate a confirmed receipt to invoices
    # ────────────────────────────────────────────────────────────────
    def allocate_receipt(
        self,
        receipt_id: int,
        request: Any,
        allocated_by: str = "system"
    ) -> Dict[str, Any]:
        """
        Allocate a confirmed receipt to invoices or to on-account/advance.
        """
        with self.db.begin():
            receipt = self.db.query(ARReceipt).filter_by(receipt_id=receipt_id).first()
            if not receipt:
                raise RecordNotFoundError(f"Receipt {receipt_id} not found")

            if receipt.receipt_status != ReceiptStatus.RECEIPT_CONFIRMED:
                raise StateTransitionError("Only RECEIPT_CONFIRMED can be allocated")

            # Extract allocation info from request
            allocation_type = request.allocation_type
            allocations = request.allocations

            total_allocated = Decimal("0")

            # Process allocations
            for alloc_item in allocations:
                if alloc_item.invoice_state_id:
                    # Allocate to specific invoice
                    invoice = self.db.query(ARInvoiceState).filter(
                        ARInvoiceState.invoice_state_id == invoice_state_id,
                        ARInvoiceState.client_id == client_id
                    ).with_for_update().first()
                    if not invoice:
                        raise RecordNotFoundError(f"Invoice {alloc_item.invoice_state_id} not found")

                    # Update invoice state
                    invoice.received_amount = (invoice.received_amount or Decimal("0")) + alloc_item.allocated_amount
                    invoice.outstanding_amount = max(
                        Decimal("0"),
                        (invoice.outstanding_amount or Decimal("0")) - alloc_item.allocated_amount
                    )
                    if invoice.outstanding_amount == Decimal("0"):
                        invoice.payment_status = "PAID"
                    elif invoice.received_amount > Decimal("0"):
                        invoice.payment_status = "PARTIALLY_PAID"

                    # Create allocation record
                    allocation = ARReceiptAllocation(
                        receipt_id=receipt_id,
                        invoice_state_id=alloc_item.invoice_state_id,
                        allocated_amount=alloc_item.allocated_amount,
                        created_by=allocated_by,
                        fiscal_period_id=receipt.fiscal_period_id
                    )
                    self.db.add(allocation)
                else:
                    # Allocate to on-account or advance
                    unalloc = ARUnallocatedBalance(
                        client_id=receipt.client_id,
                        company_key=receipt.company_key,
                        receipt_id=receipt_id,
                        amount=alloc_item.allocated_amount,
                        balance_type=BalanceType.ON_ACCOUNT if allocation_type == "ON_ACCOUNT" else BalanceType.ADVANCE,
                        created_by=allocated_by
                    )
                    self.db.add(unalloc)

                total_allocated += alloc_item.allocated_amount

            # Recompute debtor summary
            self._recompute_debtor_summary(receipt.client_id, receipt.company_key)
            self.db.flush()

            self._log_audit(
                receipt_id,
                "RECEIPT_ALLOCATED",
                "RECEIPT",
                receipt_id,
                allocated_by,
                change_description=f"Allocated {total_allocated} to {allocation_type}"
            )

            return {
                "receipt_id": receipt_id,
                "receipt_no": receipt.receipt_no,
                "allocation_type": allocation_type,
                "total_allocated": float(total_allocated),
                "created_at": datetime.utcnow().isoformat()
            }

    # ────────────────────────────────────────────────────────────────
    # PDF Generation
    # ────────────────────────────────────────────────────────────────
    def generate_receipt_pdf(self, receipt: ARReceipt) -> bytes:
        customer = self.sales_db.execute(
            text("SELECT client_name FROM client_master WHERE client_id = :cid"),
            {"cid": receipt.client_id}
        ).scalar()
        customer_name = customer or "Unknown Customer"

        payment_detail = self.db.query(ARReceiptPaymentDetail).filter_by(
            receipt_id=receipt.receipt_id
        ).first()

        bank_name = payment_detail.bank_name if payment_detail else None

        return ProfessionalReceiptGenerator.generate(
            receipt_no=receipt.receipt_no,
            receipt_date=receipt.receipt_date,
            customer_name=customer_name,
            amount=float(receipt.receipt_amount),
            currency=receipt.currency_code or "INR",
            payment_mode=receipt.receipt_mode.value,
            bank_reference=receipt.bank_reference,
            bank_name=bank_name,
            account_particulars="On Account",
            company_name="ALCHEM INDUSTRIES SURL",
            company_address="13 AV. DE LA VICTOIRE, BGF CARE",
            email="info@alchemburundi.com",
        )

    # ────────────────────────────────────────────────────────────────
    # Manual Adjustment (unchanged – already correct)
    # ────────────────────────────────────────────────────────────────
    def manual_adjust_on_account_to_invoice(
        self,
        client_id: int,
        company_key: str,
        invoice_state_id: int,
        adjust_amount: Decimal,
        from_type: str,
        remarks: str = "",
        performed_by: str = "system",
    ) -> dict:

        if from_type not in ("ADVANCE", "ON_ACCOUNT"):
            raise ValidationError("from_type must be ADVANCE or ON_ACCOUNT")
        adjust_amount = Decimal(str(adjust_amount))
        if adjust_amount <= 0:
            raise ValidationError("Adjustment amount must be positive")
        try:
            with self.db.begin():
                # --------------------------------------------------
                # Lock Debtor Account
                # --------------------------------------------------
                debtor = (
                    self.db.query(ARDebtorAccount)
                    .filter_by(
                        client_id=client_id,
                        company_key=company_key
                    )
                    .with_for_update()
                    .first()
                )
                if not debtor:
                    raise RecordNotFoundError(
                        f"Debtor account for client {client_id} not found"
                    )
                available = (
                    debtor.advance_amount
                    if from_type == "ADVANCE"
                    else debtor.on_account_amount
                )
                if adjust_amount > available:
                    raise ValidationError(
                        f"Insufficient balance. Only "
                        f"{float(available):,.2f} available in {from_type}"
                    )
                # --------------------------------------------------
                # Lock Invoice
                # --------------------------------------------------
                invoice = (
                    self.db.query(ARInvoiceState)
                    .filter_by(
                        invoice_state_id=invoice_state_id,
                        client_id=client_id,
                        company_key=company_key
                    )
                    .with_for_update()
                    .first()
                )
                if not invoice:
                    raise RecordNotFoundError(
                        f"Invoice {invoice_state_id} not found"
                    )
                if invoice.outstanding_amount <= 0:
                    raise ValidationError(
                        "Invoice is already fully paid"
                    )
                apply_amount = min(
                    adjust_amount,
                    invoice.outstanding_amount
                )
                # --------------------------------------------------
                # Update AR Invoice State
                # --------------------------------------------------
                invoice.received_amount = (
                    invoice.received_amount or Decimal("0")
                ) + apply_amount
                invoice.outstanding_amount = max(
                    Decimal("0"),
                    invoice.outstanding_amount - apply_amount
                )
                if invoice.outstanding_amount <= Decimal("0.01"):
                    invoice.payment_status = "PAID"
                elif invoice.received_amount > Decimal("0"):
                    invoice.payment_status = "PARTIALLY_PAID"
                else:
                    invoice.payment_status = "UNPAID"
                invoice.last_receipt_date = date.today()
                # --------------------------------------------------
                # Sync sales_head
                # --------------------------------------------------
                if invoice.source_invoice_id:
                    sales_payment_status = {
                        "PAID": "PAID",
                        "PARTIALLY_PAID": "PARTIAL_PAID",
                        "UNPAID": "UNPAID",
                    }.get(invoice.payment_status, "UNPAID")
                    result = self.sales_db.execute(
                        text("""
                            UPDATE sales_head
                            SET
                                received_amount = :received_amount,
                                payment_status = :payment_status,
                                payment_date = :payment_date,
                                payment_completed_date =
                                    CASE
                                        WHEN :payment_status = 'PAID'
                                        THEN CURDATE()
                                        ELSE payment_completed_date
                                    END
                            WHERE sales_inv_id = :sales_inv_id
                        """),
                        {
                            "received_amount": float(
                                invoice.received_amount or 0
                            ),
                            "payment_status": sales_payment_status,
                            "payment_date": date.today(),
                            "sales_inv_id": invoice.source_invoice_id,
                        }
                    )
                    self.sales_db.commit()
                    logger.info(
                        f"[MANUAL ADJUSTMENT SALES UPDATE] "
                        f"sales_inv_id={invoice.source_invoice_id} "
                        f"received_amount={invoice.received_amount} "
                        f"payment_status={sales_payment_status} "
                        f"rows={result.rowcount}"
                    )
                # --------------------------------------------------
                # Reduce parked balance
                # --------------------------------------------------
                if from_type == "ADVANCE":
                    debtor.advance_amount = max(
                        Decimal("0"),
                        debtor.advance_amount - apply_amount
                    )
                else:
                    debtor.on_account_amount = max(
                        Decimal("0"),
                        debtor.on_account_amount - apply_amount
                    )
                # --------------------------------------------------
                # Reverse Unallocated Balance
                # --------------------------------------------------
                reverse = ARUnallocatedBalance(
                    client_id=client_id,
                    company_key=company_key,
                    amount=-apply_amount,
                    balance_type=(
                        BalanceType.ADVANCE
                        if from_type == "ADVANCE"
                        else BalanceType.ON_ACCOUNT
                    ),
                    source_receipt_id=None,
                )
                self.db.add(reverse)
                # --------------------------------------------------
                # Manual Adjustment Record
                # --------------------------------------------------
                adj = ARManualAdjustment(
                    client_id=client_id,
                    company_key=company_key,
                    adjusted_amount=apply_amount,
                    from_type=from_type,
                    to_invoice_state_id=invoice_state_id,
                    adjustment_date=date.today(),
                    remarks=remarks,
                    created_by=performed_by,
                )
                self.db.add(adj)
                # --------------------------------------------------
                # AR Ledger Entry
                # --------------------------------------------------
                ledger = ARLedger(
                    client_id=client_id,
                    company_key=company_key,
                    entry_date=date.today(),
                    debit=Decimal("0"),
                    credit=apply_amount,
                    source_type=LedgerSourceType.ADJUSTMENT,
                    source_id=invoice_state_id,
                    particulars=f"Adj from {from_type} to invoice",
                    description=(
                        remarks
                        or f"Adjusted {apply_amount} from {from_type}"
                    ),
                )
                self.db.add(ledger)
                # --------------------------------------------------
                # Recompute Debtor Summary
                # --------------------------------------------------
                self._recompute_debtor_summary(
                    client_id,
                    company_key,
                    date.today()
                )
                self.db.flush()
                logger.info(
                    f"[MANUAL ADJUSTMENT SUCCESS] "
                    f"client={client_id} "
                    f"invoice={invoice.invoice_no} "
                    f"amount={apply_amount}"
                )
            return {
                "status": "success",
                "adjusted_amount": float(apply_amount),
                "invoice_no": invoice.invoice_no,
                "invoice_payment_status": invoice.payment_status,
                "invoice_received_amount": float(invoice.received_amount),
                "new_outstanding": float(invoice.outstanding_amount),
                "new_on_account_amount": float(debtor.on_account_amount),
                "new_advance_amount": float(debtor.advance_amount),
                "message": (
                    f"Successfully adjusted "
                    f"{float(apply_amount):,.2f} "
                    f"from {from_type} to invoice"
                ),
            }
        except Exception:
            logger.exception(
                "Manual adjustment failed"
            )
            raise

    # ────────────────────────────────────────────────────────────────
    # Internal Helpers (mostly unchanged, minor cleanups)
    # ────────────────────────────────────────────────────────────────
    def _create_and_validate_payment_detail(
        self,
        receipt_id: int,
        mode: str,
        payload: dict | None = None,
    ) -> ARReceiptPaymentDetail:
        if payload is None:
            payload = {}
        data = {"receipt_id": receipt_id, "payment_mode": mode}

        if mode != "CASH":
            data.update({
                "bank_name": payload.get("bank_name"),
                "transaction_id": payload.get("transaction_id") or payload.get("bank_reference"),
            })

        if mode == "UPI":
            upi_id = payload.get("upi_id")
            if not upi_id:
                raise ValidationError("upi_id required for UPI")
            data["upi_id"] = upi_id

        elif mode == "CHEQUE":
            chq_no = payload.get("cheque_number")
            chq_date_str = payload.get("cheque_date")
            if not chq_no or not chq_date_str:
                raise ValidationError("cheque_number and cheque_date required for CHEQUE")
            data["cheque_number"] = chq_no
            data["cheque_date"] = date.fromisoformat(chq_date_str)
            data["clearance_status"] = ClearanceStatus.PENDING

        elif mode == "DD":
            dd_no = payload.get("dd_number")
            dd_date_str = payload.get("dd_issue_date")
            if not dd_no or not dd_date_str:
                raise ValidationError("dd_number and dd_issue_date required for DD")
            data["dd_number"] = dd_no
            data["dd_issue_date"] = date.fromisoformat(dd_date_str)
            data["clearance_status"] = ClearanceStatus.PENDING

        if mode == "CASH" and any(payload.get(k) for k in [
            "bank_name", "transaction_id", "upi_id", "cheque_number", "dd_number"
        ]):
            raise ValidationError("CASH receipts cannot include banking/cheque/DD fields")

        return ARReceiptPaymentDetail(**data)

    def _get_payment_mode_id(self, mode_name: str) -> int:
        from app.models.accounting.payment_mode import PaymentMode

        mode = self.db.query(PaymentMode).filter(
            PaymentMode.name == mode_name,
            PaymentMode.is_active == True
        ).first()

        if mode:
            if not mode.ledger_account_id:
                raise ValidationError(
                    f"Payment mode '{mode.name}' has no ledger account mapped. "
                    "Configure in Accounting Configuration > Payment Mode Ledgers."
                )
            return mode.id

        # Fuzzy fallback
        normalized = mode_name.upper().replace(" ", "_").replace("-", "_")
        mode = self.db.query(PaymentMode).filter(
            func.upper(PaymentMode.name) == normalized,
            PaymentMode.is_active == True
        ).first()

        if mode:
            if not mode.ledger_account_id:
                raise ValidationError(
                    f"Payment mode '{mode.name}' has no ledger account mapped."
                )
            return mode.id

        raise ValidationError(
            f"Payment mode '{mode_name}' not configured. "
            "Create it in Accounting Configuration > Payment Mode Ledgers."
        )

    def _perform_allocation_and_posting_no_post(
        self,
        receipt: ARReceipt,
        payload: dict,
        receipt_date: date,
        amount: Decimal,
        payment_type: str,
        sales_invoice_ids: List[str]
    ) -> Tuple[Decimal, Decimal]:
        remaining = amount
        allocated_total = Decimal("0")

        if payment_type == "AGAINST_INVOICE":
            if not sales_invoice_ids:
                raise ValidationError("invoice_ids required for AGAINST_INVOICE")

            inv_states = self._get_or_create_invoice_states(
                sales_invoice_ids, receipt.client_id, receipt.company_key
            )

            for inv_state in inv_states:
                if remaining <= 0:
                    break
                alloc_amt = min(remaining, inv_state.outstanding_amount)
                if alloc_amt > 0:
                    alloc = ARReceiptAllocation(
                        receipt_id=receipt.receipt_id,
                        invoice_state_id=inv_state.invoice_state_id,
                        allocated_amount=alloc_amt,
                        fiscal_period_id=receipt.fiscal_period_id
                    )
                    self.db.add(alloc)

                    inv_state.received_amount = (inv_state.received_amount or Decimal("0")) + alloc_amt
                    inv_state.outstanding_amount = max(Decimal("0"), inv_state.outstanding_amount - alloc_amt)
                    inv_state.last_receipt_date = receipt_date
                    inv_state.payment_status = "PAID" if inv_state.outstanding_amount == 0 else "PARTIALLY_PAID"

                    remaining -= alloc_amt
                    allocated_total += alloc_amt

                    # ← ADD THIS: sync sales_head for every allocation path
                    if inv_state.source_invoice_id:
                        self._update_sales_invoice_payment_status(inv_state, receipt_date)

            self.db.flush()

        if remaining > 0 or payment_type in ["ON_ACCOUNT", "ADVANCE"]:
            balance_type = BalanceType.ON_ACCOUNT if payment_type == "ON_ACCOUNT" else BalanceType.ADVANCE
            unalloc = ARUnallocatedBalance(
                client_id=receipt.client_id,
                company_key=receipt.company_key,
                source_receipt_id=receipt.receipt_id,
                amount=remaining if remaining > 0 else amount,
                balance_type=balance_type
            )
            self.db.add(unalloc)
            self.db.flush()

        ledger_entry = ARLedger(
            client_id=receipt.client_id,
            company_key=receipt.company_key,
            entry_date=receipt_date,
            credit=amount,
            source_type=LedgerSourceType.RECEIPT,
            source_id=receipt.receipt_id,
            particulars=f"Receipt {receipt.receipt_no} - {payment_type.replace('_', ' ')}",
            description=receipt.remarks or f"Received via {receipt.receipt_mode.value}"
        )
        self.db.add(ledger_entry)
        self.db.flush()

        logger.info(f"[AR LEDGER] Legacy entry created for receipt {receipt.receipt_id}")

        return allocated_total, remaining

    def _perform_allocation_and_posting(
        self,
        receipt: ARReceipt,
        payload: dict,
        receipt_date: date,
        amount: Decimal,
        payment_type: str,
        sales_invoice_ids: List[str],
        client_id: int,
        company_key: str,
        mode_str: str,
        receipt_mode_value: str
    ) -> Tuple[Decimal, Decimal]:
        """
        Full allocation logic with GL posting (for confirmed/CASH receipts).
        Updates both AR tables and sales_head table.
        """
        try:
            remaining = Decimal(amount)
            allocated_total = Decimal("0")

            # 1. Allocate to specific invoices
            if payment_type == "AGAINST_INVOICE" and sales_invoice_ids:
                filtered_ids = [
                    str(sid).strip()
                    for sid in sales_invoice_ids
                    if str(sid).strip() and str(sid).strip().lower() != "none"
                ]

                if filtered_ids:
                    inv_states = self._get_or_create_invoice_states(
                        filtered_ids, client_id, company_key
                    )

                    for inv_state in inv_states:
                        if remaining <= 0:
                            break

                        alloc_amt = min(remaining, inv_state.outstanding_amount or Decimal("0"))
                        if alloc_amt > 0:
                            # Create allocation record
                            alloc = ARReceiptAllocation(
                                receipt_id=receipt.receipt_id,
                                invoice_state_id=inv_state.invoice_state_id,
                                allocated_amount=alloc_amt,
                                fiscal_period_id=receipt.fiscal_period_id,
                            )
                            self.db.add(alloc)

                            # Update AR Invoice State
                            inv_state.received_amount = (
                                inv_state.received_amount or Decimal("0")
                            ) + alloc_amt

                            inv_state.outstanding_amount = max(
                                Decimal("0"),
                                (inv_state.outstanding_amount or Decimal("0")) - alloc_amt
                            )

                            inv_state.last_receipt_date = receipt_date

                            # Determine latest payment status
                            if inv_state.outstanding_amount <= Decimal("0.01"):
                                inv_state.payment_status = "PAID"
                            elif inv_state.received_amount > Decimal("0"):
                                inv_state.payment_status = "PARTIALLY_PAID"
                            else:
                                inv_state.payment_status = "UNPAID"

                            sales_payment_status = {
                                "PAID": "PAID",
                                "PARTIALLY_PAID": "PARTIAL_PAID",
                                "UNPAID": "UNPAID"
                            }[inv_state.payment_status]

                            logger.info(
                                f"[SALES UPDATE] sales_inv_id={inv_state.source_invoice_id} | "
                                f"received={inv_state.received_amount} | status={sales_payment_status}"
                            )

                            # === CRITICAL: Update sales_head table ===
                            if inv_state.source_invoice_id:
                                self._update_sales_invoice_payment_status(inv_state, receipt_date)
                            else:
                                logger.warning(f"[MISSING SOURCE ID] invoice_state_id={inv_state.invoice_state_id}")

                            remaining -= alloc_amt
                            allocated_total += alloc_amt

                            # Link invoice details to receipt (first invoice only)
                            if not receipt.source_invoice_id:
                                receipt.source_invoice_id = inv_state.source_invoice_id
                                receipt.invoice_no = inv_state.invoice_no
                                receipt.invoice_date = inv_state.invoice_date

                        self.db.flush()

            # 2. Handle remaining amount (ON_ACCOUNT / ADVANCE)
            if remaining > Decimal("0") or payment_type in ["ON_ACCOUNT", "ADVANCE"]:
                if payment_type == "AGAINST_INVOICE" and allocated_total > 0:
                    balance_type = BalanceType.ON_ACCOUNT
                else:
                    balance_type = BalanceType.ON_ACCOUNT if payment_type == "ON_ACCOUNT" else BalanceType.ADVANCE

                unalloc = ARUnallocatedBalance(
                    client_id=client_id,
                    company_key=company_key,
                    source_receipt_id=receipt.receipt_id,
                    amount=remaining if remaining > 0 else amount,
                    balance_type=balance_type
                )
                self.db.add(unalloc)
                self.db.flush()

            # 3. AR Ledger Entry
            ledger_entry = ARLedger(
                client_id=client_id,
                company_key=company_key,
                entry_date=receipt_date,
                credit=amount,
                source_type=LedgerSourceType.RECEIPT,
                source_id=receipt.receipt_id,
                particulars=f"Receipt {receipt.receipt_no} - {payment_type.replace('_', ' ')}",
                description=receipt.remarks or f"Received via {receipt_mode_value}"
            )
            self.db.add(ledger_entry)
            self.db.flush()

            # Recompute debtor summary
            self._recompute_debtor_summary(client_id, company_key, receipt_date)

            logger.info(f"✅ Allocation completed for receipt {receipt.receipt_no} | "
                       f"Linked Invoice: {receipt.invoice_no or 'N/A'} | "
                       f"Allocated: {allocated_total}")

            return allocated_total, remaining

        except Exception as e:
            logger.exception("❌ Error in _perform_allocation_and_posting")
            raise

    # ────────────────────────────────────────────────────────────────
    # Other methods (unchanged or minor cleanups)
    # ────────────────────────────────────────────────────────────────
    def _get_or_create_invoice_states(
        self, sales_ids: List[str], client_id: int, company_key: str
    ) -> List[ARInvoiceState]:
        states = []
        for sid in sales_ids:
            if not sid or str(sid).strip().lower() == "none":
                continue

            state = None
            sid_trim = str(sid).strip()
            numeric_id = None

            # Try integer-based lookups first (invoice_state_id or source_invoice_id)
            try:
                numeric_id = int(sid_trim)
            except ValueError:
                numeric_id = None

            if numeric_id is not None:
                state = self.db.query(ARInvoiceState).filter_by(invoice_state_id=numeric_id).first()
                if not state:
                    state = self.db.query(ARInvoiceState).filter_by(source_invoice_id=numeric_id).first()

            if not state:
                # Lookup by sales invoice number
                sales_inv = self.sales_db.execute(
                    text("""
                        SELECT sh.sales_inv_id, sh.sales_inv_no, sh.invoice_date,
                               sh.final_amount, sh.client_id, sh.company_key
                        FROM sales_head sh
                        WHERE sh.sales_inv_no = :sid AND sh.approval_status = 'APPROVED'
                    """),
                    {"sid": sid_trim}
                ).fetchone()

                if not sales_inv:
                    raise RecordNotFoundError(f"Approved invoice '{sid_trim}' not found")

                if sales_inv.client_id != client_id:
                    raise ValidationError(f"Invoice '{sid_trim}' belongs to different client")

                state = self.db.query(ARInvoiceState).filter_by(source_invoice_id=sales_inv.sales_inv_id).first()

                if not state:
                    invoice_date = sales_inv.invoice_date.date() if isinstance(sales_inv.invoice_date, datetime) else sales_inv.invoice_date or date.today()
                    due_date = invoice_date + timedelta(days=30)
                    final_amount = Decimal(str(sales_inv.final_amount or 0))

                    state = ARInvoiceState(
                        source_invoice_id=sales_inv.sales_inv_id,
                        invoice_no=sales_inv.sales_inv_no or f"INV-{sales_inv.sales_inv_id}",
                        invoice_date=invoice_date,
                        due_date=due_date,
                        client_id=client_id,
                        company_key=company_key,
                        invoice_amount=final_amount,
                        received_amount=Decimal("0"),
                        outstanding_amount=final_amount,
                        payment_status="UNPAID",
                        currency_code="INR",
                        exchange_rate=Decimal("1.000000"),
                        base_amount=final_amount,
                        base_outstanding=final_amount,
                        gl_posted=False,
                        notes="Lazy created during receipt"
                    )
                    self.db.add(state)
                    self.db.flush()

            # Allow recording receipts even if invoice is fully paid
            # (allocation logic will handle overpayments/unallocated amounts)
            if state is not None:
                states.append(state)
                logger.info("✅ Allocation step completed")

        return states

    def _recompute_debtor_summary(
        self,
        client_id: int,
        company_key: str = "ABC",
        last_payment_date: date | None = None
    ):
        try:
            debtor = self.db.query(ARDebtorAccount).filter_by(
                client_id=client_id, company_key=company_key
            ).with_for_update().first()

            if not debtor:
                debtor = ARDebtorAccount(
                    client_id=client_id,
                    company_key=company_key,
                    credit_limit=Decimal("0"),
                    total_debit=Decimal("0"),
                    total_credit=Decimal("0"),
                    outstanding_amount=Decimal("0"),
                    advance_amount=Decimal("0"),
                    on_account_amount=Decimal("0"),
                    unallocated_amount=Decimal("0"),
                    status="ACTIVE"
                )
                self.db.add(debtor)
                self.db.flush()

            # Source of Truth: ar_invoice_state
            inv_summary = self.db.query(
                func.coalesce(func.sum(ARInvoiceState.invoice_amount), Decimal("0")).label("debit"),
                func.coalesce(func.sum(ARInvoiceState.outstanding_amount), Decimal("0")).label("outstanding"),
                func.coalesce(func.sum(ARInvoiceState.received_amount), Decimal("0")).label("received")
            ).filter_by(client_id=client_id, company_key=company_key).first()

            # Total Credit from Allocations (most reliable)
            total_credit = self.db.query(
                func.coalesce(func.sum(ARReceiptAllocation.allocated_amount), Decimal("0"))
            ).join(ARReceipt, ARReceipt.receipt_id == ARReceiptAllocation.receipt_id)\
             .filter(
                ARReceipt.client_id == client_id,
                ARReceipt.company_key == company_key
            ).scalar() or Decimal("0")

            on_account = self.db.query(
                func.coalesce(func.sum(ARUnallocatedBalance.amount), Decimal("0"))
            ).filter(
                ARUnallocatedBalance.client_id == client_id,
                ARUnallocatedBalance.company_key == company_key,
                ARUnallocatedBalance.balance_type == BalanceType.ON_ACCOUNT
            ).scalar() or Decimal("0")

            advance = self.db.query(
                func.coalesce(func.sum(ARUnallocatedBalance.amount), Decimal("0"))
            ).filter(
                ARUnallocatedBalance.client_id == client_id,
                ARUnallocatedBalance.company_key == company_key,
                ARUnallocatedBalance.balance_type == BalanceType.ADVANCE
            ).scalar() or Decimal("0")

            debtor.total_debit = inv_summary.debit or Decimal("0")
            debtor.total_credit = total_credit
            debtor.outstanding_amount = inv_summary.outstanding or Decimal("0")
            debtor.on_account_amount = max(Decimal("0"), on_account)
            debtor.advance_amount = max(Decimal("0"), advance)
            debtor.unallocated_amount = debtor.on_account_amount + debtor.advance_amount

            if last_payment_date:
                debtor.last_payment_date = last_payment_date

            self.db.flush()

            logger.info(f"[RECOMPUTE] Client {client_id} | Debit={debtor.total_debit} | "
                       f"Credit={debtor.total_credit} | Outstanding={debtor.outstanding_amount}")

        except Exception as e:
            logger.exception(f"Recompute failed for client {client_id}")
            raise

    def _log_audit(
        self,
        receipt_id: Optional[int],
        action: str,
        entity_type: str,
        entity_id: int,
        performed_by: str,
        change_description: Optional[str] = None
    ):
        log = ARAuditLog(
            receipt_id=receipt_id,
            action=action,
            entity_type=entity_type,
            entity_id=entity_id,
            performed_by=performed_by,
            change_description=change_description
        )
        self.db.add(log)

    # ────────────────────────────────────────────────────────────────
    # Read-only / Reporting methods (unchanged)
    # ────────────────────────────────────────────────────────────────
    def get_receipt(self, receipt_id: int) -> ReceiptResponse:
        receipt = self.repo.get_receipt(receipt_id)
        if not receipt:
            raise RecordNotFoundError(f"Receipt {receipt_id} not found")
        return ReceiptResponse.from_orm(receipt)

    def list_receipts(
        self,
        client_id: Optional[int] = None,
        status: Optional[ReceiptStatus] = None,
        date_from: Optional[date] = None,
        date_to: Optional[date] = None,
        fiscal_period_id: Optional[int] = None,
        skip: int = 0,
        limit: int = 100,
    ) -> Tuple[List[ReceiptResponse], int]:
        receipts, total = self.repo.list_receipts(
            client_id=client_id,
            status=status,
            date_from=date_from,
            date_to=date_to,
            fiscal_period_id=fiscal_period_id,
            skip=skip,
            limit=limit,
        )
        
        # Compute payment_type for each receipt dynamically (not from DB)
        result = []
        for receipt in receipts:
            # Determine payment_type based on allocations and unallocated balances
            allocated = self.db.query(
                func.coalesce(func.sum(ARReceiptAllocation.allocated_amount), Decimal("0"))
            ).filter(
                ARReceiptAllocation.receipt_id == receipt.receipt_id
            ).scalar() or Decimal("0")

            unalloc_entry = self.db.query(ARUnallocatedBalance).filter(
                ARUnallocatedBalance.source_receipt_id == receipt.receipt_id
            ).first()

            if allocated > 0:
                computed_payment_type = "AGAINST_INVOICE"
            elif unalloc_entry:
                computed_payment_type = unalloc_entry.balance_type.value  # "ON_ACCOUNT" or "ADVANCE"
            else:
                computed_payment_type = "ON_ACCOUNT"

            # Attach computed payment_type to ORM object before conversion
            receipt.payment_type = computed_payment_type
            result.append(ReceiptResponse.from_orm(receipt))
        
        return result, total

    def get_invoice_payment_status(self, invoice_id: int) -> InvoicePaymentStatus:
        inv_state = self.repo.get_invoice_state_by_invoice_id(invoice_id)
        if not inv_state:
            raise RecordNotFoundError(f"Invoice {invoice_id} not found")

        today = date.today()
        days_outstanding = (today - inv_state.due_date).days if inv_state.due_date else 0

        if days_outstanding <= 30:
            aging_bucket = "0-30"
        elif days_outstanding <= 60:
            aging_bucket = "31-60"
        elif days_outstanding <= 90:
            aging_bucket = "61-90"
        else:
            aging_bucket = "90+"

        payment_status = "UNPAID"
        if inv_state.outstanding_amount == 0:
            payment_status = "PAID"
        elif inv_state.outstanding_amount < inv_state.invoice_amount:
            payment_status = "PARTIALLY_PAID"

        return InvoicePaymentStatus(
            source_invoice_id=invoice_id,
            invoice_no=inv_state.invoice_no,
            invoice_amount=inv_state.invoice_amount,
            received_amount=inv_state.received_amount,
            outstanding_amount=inv_state.outstanding_amount,
            payment_status=payment_status,
            days_outstanding=days_outstanding,
            aging_bucket=aging_bucket,
            gl_reconciled=True,  # TODO: real check later
        )

    def get_ar_aging(self, client_id: int, fiscal_period_id: Optional[int] = None) -> ARAging:
        invoices = self.repo.get_open_invoices_for_client(client_id, fiscal_period_id=fiscal_period_id)

        today = date.today()
        buckets = {
            "0-30": {"count": 0, "amount": Decimal(0)},
            "31-60": {"count": 0, "amount": Decimal(0)},
            "61-90": {"count": 0, "amount": Decimal(0)},
            "90+": {"count": 0, "amount": Decimal(0)},
        }
        total_outstanding = Decimal(0)

        for inv in invoices:
            if inv.outstanding_amount > 0:
                days = (today - inv.due_date).days
                total_outstanding += inv.outstanding_amount

                if days <= 30:
                    buckets["0-30"]["count"] += 1
                    buckets["0-30"]["amount"] += inv.outstanding_amount
                elif days <= 60:
                    buckets["31-60"]["count"] += 1
                    buckets["31-60"]["amount"] += inv.outstanding_amount
                elif days <= 90:
                    buckets["61-90"]["count"] += 1
                    buckets["61-90"]["amount"] += inv.outstanding_amount
                else:
                    buckets["90+"]["count"] += 1
                    buckets["90+"]["amount"] += inv.outstanding_amount

        client = self.repo.get_client(client_id)
        if not client:
            raise RecordNotFoundError(f"Client {client_id} not found")

        return ARAging(
            client_id=client_id,
            client_name=client.client_name,
            total_outstanding=total_outstanding,
            currency_code="INR",
            days_0_30=buckets["0-30"]["amount"],
            days_31_60=buckets["31-60"]["amount"],
            days_61_90=buckets["61-90"]["amount"],
            days_90_plus=buckets["90+"]["amount"],
            buckets=[
                {"bucket_name": k, "count": v["count"], "total_amount": v["amount"]}
                for k, v in buckets.items()
            ],
            computed_date=today.isoformat(),
        )

    def get_receipt_audit_trail(self, receipt_id: int, limit: int = 100) -> List[dict]:
        logs = self.repo.get_audit_logs(receipt_id, limit)
        return [log.__dict__ for log in logs]

    def list_receipts_enhanced(
        self,
        client_id: Optional[int] = None,
        status: Optional[ReceiptStatus] = None,
        date_from: Optional[date] = None,
        date_to: Optional[date] = None,
        fiscal_period_id: Optional[int] = None,
        skip: int = 0,
        limit: int = 100,
    ) -> Tuple[List[dict], int]:
        
        # Get receipts from repo
        receipts, total = self.repo.list_receipts(
            client_id=client_id,
            status=status,
            date_from=date_from,
            date_to=date_to,
            fiscal_period_id=fiscal_period_id,
            skip=skip,
            limit=limit,
        )

        enhanced = []
        for receipt in receipts:
            # Get client name safely
            client = self.repo.get_client(receipt.client_id) if hasattr(self.repo, 'get_client') else None
            client_name = client.client_name if client else f"Client #{receipt.client_id}"

            # Allocated amount
            allocated = self.db.query(
                func.coalesce(func.sum(ARReceiptAllocation.allocated_amount), Decimal("0"))
            ).filter(ARReceiptAllocation.receipt_id == receipt.receipt_id).scalar() or Decimal("0")

            # Payment Type
            if allocated > 0:
                payment_type = "AGAINST_INVOICE"
            else:
                unalloc = self.db.query(ARUnallocatedBalance).filter(
                    ARUnallocatedBalance.source_receipt_id == receipt.receipt_id
                ).first()
                payment_type = unalloc.balance_type.value if unalloc else "ON_ACCOUNT"

            enhanced.append({
                "receipt_id": receipt.receipt_id,
                "receipt_no": receipt.receipt_no,
                "receipt_date": receipt.receipt_date.isoformat() if receipt.receipt_date else None,
                "client_id": receipt.client_id,
                "client_name": client_name,
                "receipt_amount": float(receipt.receipt_amount),
                "allocated_amount": float(allocated),
                "unallocated_amount": float(receipt.receipt_amount - allocated),
                "receipt_mode": str(receipt.receipt_mode),
                "payment_type": payment_type,
                "receipt_status": receipt.receipt_status.value,
                "bank_reference": receipt.bank_reference,
                "bank_name": getattr(receipt, 'bank_name', None),
                "remarks": getattr(receipt, 'remarks', ''),
                "created_by": getattr(receipt, 'created_by', ''),
            })

        return enhanced, total

    @staticmethod
    def _get_sti_service_token() -> str:
        """Get cached or fresh JWT token for backend STI calls"""
        with _token_lock:
            now = datetime.utcnow()

            # Return cached token if valid
            if (_sti_token_cache["token"] and 
                _sti_token_cache["expires_at"] and 
                _sti_token_cache["expires_at"] > now):
                return _sti_token_cache["token"]

            # Priority 1: Use long-lived token from config
            if settings.STI_SERVICE_TOKEN and settings.STI_SERVICE_TOKEN.strip():
                _sti_token_cache["token"] = settings.STI_SERVICE_TOKEN.strip()
                _sti_token_cache["expires_at"] = now + timedelta(days=30)
                logger.info("✅ Using configured long-lived STI token")
                return _sti_token_cache["token"]

            # Priority 2: Login with service credentials
            try:
                login_url = f"{settings.SALES_SERVICE_URL.rstrip('/')}/auth/signin"
                
                payload = {
                    "username": settings.STI_SERVICE_USERNAME,
                    "password": settings.STI_SERVICE_PASSWORD,
                    "otp": ""
                }

                resp = requests.post(login_url, json=payload, timeout=10)

                if resp.status_code == 200:
                    data = resp.json()
                    token = data.get("access_token") or data.get("token")
                    if token:
                        _sti_token_cache["token"] = token
                        _sti_token_cache["expires_at"] = now + timedelta(seconds=settings.STI_TOKEN_TTL_SECONDS)
                        logger.info(f"✅ STI service token refreshed (expires in {settings.STI_TOKEN_TTL_SECONDS}s)")
                        return token

                logger.error(f"STI login failed: {resp.status_code} - {resp.text[:200]}")

            except Exception as e:
                logger.error(f"STI authentication error: {e}")

            raise ValidationError("Failed to authenticate with STI service. Check credentials or STI_SERVICE_TOKEN.")

    def trigger_sti_generation(
        self,
        sales_inv_id: int,
        paid_amount: Decimal,
        payment_status: str,
        auth_token: Optional[str] = None
    ) -> dict:
        """
        Trigger STI generation in Sales Service.
        Returns:
        {
            "success": bool,
            "status_code": int,
            "response": str
        }
        """
        # <<< FIX #1: [STI ENTRY] log lives here, uses correct local variable names
        logger.info(
            f"[STI ENTRY] "
            f"salesInvId={sales_inv_id} | "
            f"paidAmount={paid_amount} | "
            f"paymentStatus={payment_status}"
        )
    
        try:
            # TOKEN RESOLUTION
            if not auth_token:
                logger.warning(
                    f"[STI] No request token provided for salesInvId={sales_inv_id}. "
                    f"Using service token."
                )
                auth_token = self._get_sti_service_token()
    
            headers = {
                "Authorization": f"Bearer {auth_token}",
                "Content-Type": "application/json"
            }
    
            url = (
                "http://alchem.tejgroup.in:8085/sales-service-local-testing/salesinvoice/sti/generate"
            )
    
            start_time = datetime.utcnow()
    
            response = requests.post(
                url,
                params={
                    "salesInvId": sales_inv_id,
                    "paidAmount": float(paid_amount),
                    "paymentStatus": payment_status
                },
                headers=headers,
                timeout=30
            )
    
            response_time = (datetime.utcnow() - start_time).total_seconds()
            response_text = response.text[:1000] if response.text else ""
    
            # SUCCESS
            if response.ok:
                logger.info(
                    f"[STI SUCCESS] "
                    f"salesInvId={sales_inv_id} | "
                    f"paidAmount={float(paid_amount):.2f} | "
                    f"paymentStatus={payment_status} | "
                    f"httpStatus={response.status_code} | "
                    f"time={response_time:.2f}s"
                )
                self._log_sti_to_file(
                    status="SUCCESS",
                    sales_inv_id=sales_inv_id,
                    paid_amount=paid_amount,
                    payment_status=payment_status,
                    http_status=response.status_code,
                    response_time=response_time,
                    response=response_text
                )
                return {
                    "success": True,
                    "status_code": response.status_code,
                    "response": response_text
                }
    
            # HTTP FAILURE
            logger.error(
                f"[STI FAILED] "
                f"salesInvId={sales_inv_id} | "
                f"paidAmount={float(paid_amount):.2f} | "
                f"paymentStatus={payment_status} | "
                f"httpStatus={response.status_code} | "
                f"response={response_text}"
            )
            self._log_sti_to_file(
                status="FAILED",
                sales_inv_id=sales_inv_id,
                paid_amount=paid_amount,
                payment_status=payment_status,
                http_status=response.status_code,
                response=response_text,
                error=f"HTTP {response.status_code}"
            )
            return {
                "success": False,
                "status_code": response.status_code,
                "response": response_text
            }
    
        except Exception as e:
            logger.exception(
                f"[STI EXCEPTION] "
                f"salesInvId={sales_inv_id} | "
                f"paidAmount={float(paid_amount):.2f} | "
                f"paymentStatus={payment_status}"
            )
            self._log_sti_to_file(
                status="FAILED",
                sales_inv_id=sales_inv_id,
                paid_amount=paid_amount,
                payment_status=payment_status,
                error=str(e)
            )
            return {
                "success": False,
                "status_code": 0,
                "response": str(e)
            }
    
    def _log_sti_to_file(
        self,
        status: str,
        sales_inv_id: int,
        paid_amount: Decimal,
        payment_status: str,
        http_status: int = None,
        response_time: float = None,
        response: str = None,
        error: str = None
    ):
        """
        Dedicated STI log file.
        """
        try:
            LOG_DIR = "/var/www/html/alchem-accounts/development/backend/logs"
            LOG_FILE = os.path.join(LOG_DIR, "sti_generation.log")
            os.makedirs(LOG_DIR, exist_ok=True)
            timestamp = datetime.now().strftime(
                "%Y-%m-%d %H:%M:%S.%f"
            )[:-3]
            if status == "SUCCESS":
                log_line = (
                    f"{timestamp} | "
                    f"SUCCESS | "
                    f"salesInvId={sales_inv_id} | "
                    f"paidAmount={float(paid_amount):.2f} | "
                    f"paymentStatus={payment_status} | "
                    f"httpStatus={http_status} | "
                    f"responseTime={response_time:.2f}s | "
                    f"response={response}\n"
                )
            else:
                log_line = (
                    f"{timestamp} | "
                    f"FAILED | "
                    f"salesInvId={sales_inv_id} | "
                    f"paidAmount={float(paid_amount):.2f} | "
                    f"paymentStatus={payment_status} | "
                    f"httpStatus={http_status} | "
                    f"error={error} | "
                    f"response={response}\n"
                )
            with open(LOG_FILE, "a", encoding="utf-8") as f:
                f.write(log_line)
            logger.debug(
                f"[STI LOG] Written to {LOG_FILE}"
            )
        except Exception as log_err:
            logger.warning(
                f"[STI LOG FAILED] {str(log_err)}"
            )

    def _update_sales_invoice_payment_status(self, inv_state, receipt_date):
        try:
            sales_payment_status = {
                "PAID": "PAID",
                "PARTIALLY_PAID": "PARTIAL_PAID",
                "UNPAID": "UNPAID"
            }.get(inv_state.payment_status, "UNPAID")

            result = self.sales_db.execute(
                text("""
                    UPDATE sales_head
                    SET
                        payment_status = :payment_status,
                        received_amount = :received_amount,
                        payment_date = :payment_date,
                        payment_completed_date =
                            CASE
                                WHEN :payment_status = 'PAID'
                                THEN CURDATE()
                                ELSE payment_completed_date
                            END
                    WHERE sales_inv_id = :sales_inv_id
                """),
                {
                    "payment_status": sales_payment_status,
                    "received_amount": float(inv_state.received_amount),
                    "payment_date": receipt_date,
                    "sales_inv_id": inv_state.source_invoice_id,
                }
            )

            self.sales_db.flush()  # ← was commit(); caller commits

            logger.info(
                f"[SALES UPDATE] invoice={inv_state.source_invoice_id} "
                f"received={inv_state.received_amount} rows={result.rowcount}"
            )
            
            if result.rowcount == 0:
                logger.warning(f"[SALES UPDATE WARNING] No row matched for sales_inv_id={inv_state.source_invoice_id}")

        except Exception:
            logger.exception(f"[SALES UPDATE FAILED] invoice={inv_state.source_invoice_id}")
            raise