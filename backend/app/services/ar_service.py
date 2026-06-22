# backend/app/services/ar_service.py
import logging
from typing import List, Optional, Tuple, Dict, Any
from decimal import Decimal
from datetime import date, datetime, timedelta

from sqlalchemy.orm import Session
from sqlalchemy import func, text

# Models
from app.models.ar.ar_receipt import ARReceipt, ARAuditLog, ReceiptStatus, ReceiptMode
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
from app.services.ledger_service import LedgerService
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

logger = logging.getLogger(__name__)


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

    if m in ("BANK_TRANSFER", "NEFT", "RTGS", "IMPS", "SWIFT", "BANK", "TRANSFER"):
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
    def __init__(self, db: Session, sales_db: Session):
        self.db = db
        self.sales_db = sales_db
        self.repo = ARRepo(db, sales_db)
        self.ledger_service = LedgerService(db)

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
        # Try payment mode first (fast path)
        mode = self.db.query(PaymentMode).filter(
            PaymentMode.name.ilike(mode_name),
            PaymentMode.is_active == True
        ).first()

        if mode and mode.ledger_account_id:
            acc = self.db.query(ChartOfAccount).get(mode.ledger_account_id)
            if acc and acc.allow_posting:
                logger.info(
                    f"[DEBIT RESOLVE] Using direct postable ledger from mode '{mode_name}': "
                    f"{acc.code} - {acc.name} (ID {acc.id})"
                )
                return mode.ledger_account_id

        # If mode has no postable ledger → require bank
        if not bank_id:
            raise ValidationError(
                f"Payment mode '{mode_name}' is not mapped to a postable ledger account. "
                "Please select a bank and ensure it has a ledger mapping."
            )

        # Resolve from bank mapping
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
        if not acc:
            raise ValidationError(f"Ledger account {mapping.ledger_account_id} not found")

        if not acc.allow_posting:
            raise ValidationError(
                f"Bank ledger account {acc.code} ({acc.name}) is not postable"
            )

        logger.info(
            f"[DEBIT RESOLVE] Using bank-mapped ledger for mode '{mode_name}': "
            f"{acc.code} - {acc.name} (ID {acc.id})"
        )

        return mapping.ledger_account_id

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
        requires_bank = mode_str in {"CHEQUE", "DD", "UPI", "BANK_TRANSFER", "NEFT", "RTGS", "IMPS"}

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

        try:
            with self.db.begin():
                # Generate receipt number
                receipt_no = generate_receipt_no(self.db)

                # Create main receipt record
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
                    receipt_status=ReceiptStatus.RECEIPT_CONFIRMED,
                    snapshot_locked=True,
                    created_by=payload.get("created_by", "system"),
                    currency_code="INR",
                    exchange_rate=Decimal("1.000000"),
                    base_amount=receipt_amount,
                )
                self.db.add(receipt)
                self.db.flush()

                receipt_id = receipt.receipt_id

                # Create payment detail record
                detail = self._create_and_validate_payment_detail(
                    receipt_id=receipt_id,
                    payload=payload,
                    mode=mode_str
                )
                self.db.add(detail)

                # Handle invoice allocation (if AGAINST_INVOICE)
                sales_invoice_ids: List[str] = []
                if payment_type == "AGAINST_INVOICE":
                    invoice_ids_raw = payload.get("invoice_ids", [])
                    if not invoice_ids_raw:
                        raise ValidationError("invoice_ids required for AGAINST_INVOICE")
                    sales_invoice_ids = [str(iid).strip() for iid in invoice_ids_raw if str(iid).strip()]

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
                self._log_audit(
                    receipt_id=receipt_id,
                    action="RECEIPT_AUTO_CONFIRMED",
                    entity_type="RECEIPT",
                    entity_id=receipt_id,
                    performed_by=receipt.created_by,
                    change_description=f"Direct confirmed {payment_type} via {mode_str} - {receipt_amount}"
                )

                # ── GL Posting (inside same transaction) ───────────────────────────────
                posting_service = EventPostingService(self.db)

                context: Dict[str, Any] = {
                    "client_id": client_id,
                    "company_key": company_key,
                    "payment_mode_name": mode_str,
                    "receipt_amount": receipt_amount,
                    "allocated_amount": allocated,
                    "unallocated_amount": unallocated,
                    "reference_id": receipt_id,
                    "reference_no": receipt_no,
                    "date": receipt_date,
                    "narration": f"Receipt {receipt_no} - {payment_type} - {mode_str}",
                }

                debit_account_id = self._resolve_receipt_debit_account(
                    mode_name=mode_str,
                    bank_id=bank_id,
                    payload=payload
                )
                context["debit_account_id"] = debit_account_id

                if bank_id:
                    context["bank_id"] = bank_id

                logger.debug(f"Current mode_str for GL context: '{mode_str}'")
                if mode_str == "CASH":
                    logger.debug("Fetching payment_mode_id for CASH")
                    try:
                        context["payment_mode_id"] = self._get_payment_mode_id(mode_str)
                        logger.debug(f"Successfully added payment_mode_id: {context['payment_mode_id']}")
                    except ValidationError as ve:
                        logger.error(f"CASH payment mode config error: {ve}")
                        raise
                else:
                    logger.debug(f"Skipping payment_mode_id fetch (non-CASH mode: {mode_str})")

                try:
                    journal_result = posting_service.create_and_post_event_journal(
                        event_code="CUSTOMER_PAYMENT",
                        context=context,
                        company_id=1,
                        currency="INR",
                        exchange_rate=Decimal("1.0"),
                        performed_by_id=0,
                        performed_by_name=receipt.created_by or "system"
                    )

                    receipt.journal_id = journal_result["journal_id"]
                    logger.info(
                        f"[GL SUCCESS] Posted for receipt {receipt_no} → Journal ID {journal_result['journal_id']}"
                    )

                except Exception as post_err:
                    logger.error(f"[GL FAIL] Posting failed for receipt {receipt_no}: {str(post_err)}", exc_info=True)
                    raise ValidationError(f"Failed to post accounting entry: {str(post_err)}")

                logger.info(f"[TX SUCCESS] Receipt {receipt_no} (ID {receipt_id}) fully processed with GL")

            
            self._recompute_debtor_summary(client_id, company_key, receipt_date)
            logger.debug("[POST-TX] Debtor summary recomputed")

            return {
                "status": "confirmed",
                "receipt_id": receipt_id,
                "receipt_no": receipt_no,
                "amount": float(receipt_amount),
                "allocated": float(allocated),
                "unallocated": float(unallocated),
                "message": f"Payment recorded and confirmed (Receipt: {receipt_no})"
            }

        except Exception as e:
            if self.db.is_active:
                self.db.rollback()
                logger.warning("[TX ROLLBACK] Receipt creation failed")

            logger.exception("receive_payment_direct failed")
            if isinstance(e, (ValidationError, RecordNotFoundError)):
                raise
            raise ValidationError(f"Failed to record direct payment: {str(e)}") from e
    # ────────────────────────────────────────────────────────────────
    # Main production endpoint
    # ────────────────────────────────────────────────────────────────
    def receive_payment(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        """
        Standard receive payment.
        CASH → immediate CONFIRMED + GL post
        Others → pending approval
        """
        required = ["client_id", "receipt_date", "receipt_amount", "receipt_mode"]
        for f in required:
            if payload.get(f) in (None, "", "null"):
                raise ValidationError(f"{f} is required")

        client_id = safe_int(payload["client_id"], "client_id")
        company_key = payload.get("company_key", "ABC")
        receipt_date = date.fromisoformat(payload["receipt_date"])
        receipt_amount = Decimal(str(payload["receipt_amount"]))
        raw_mode = payload["receipt_mode"]
        payment_type = str(payload.get("payment_type", "AGAINST_INVOICE")).upper().strip()

        mode_str = normalize_receipt_mode(raw_mode)
        receipt_mode = ReceiptMode(mode_str)

        if receipt_amount <= 0:
            raise ValidationError("receipt_amount must be positive")

        if payment_type not in ["AGAINST_INVOICE", "ON_ACCOUNT", "ADVANCE"]:
            raise ValidationError(f"Invalid payment_type: {payment_type}")

        # Auto-resolve bank_account_id
        bank_id = payload.get("bank_id")
        bank_account_id = payload.get("bank_account_id")

        if bank_id and not bank_account_id:
            try:
                from app.models.bank_ledger_mapping import BankLedgerMapping
                mapping = self.db.query(BankLedgerMapping).filter_by(
                    bank_id=bank_id, is_default=True
                ).first()
                if mapping and mapping.ledger_account:
                    bank_account_id = mapping.ledger_account.code
                    payload["bank_account_id"] = bank_account_id
                    logger.info(f"Auto-resolved bank_account_id: {bank_account_id}")
                else:
                    raise ValidationError(f"No ledger mapping for bank_id={bank_id}")
            except Exception as e:
                raise ValidationError(f"Bank mapping failed: {str(e)}")

        with self.db.begin():
            receipt_no = generate_receipt_no(self.db)
            is_immediate = mode_str in PaymentModeGroup.IMMEDIATE_POST

            receipt = ARReceipt(
                client_id=client_id,
                company_key=company_key,
                receipt_date=receipt_date,
                receipt_no=receipt_no,
                receipt_amount=receipt_amount,
                receipt_mode=receipt_mode,
                bank_reference=payload.get("bank_reference"),
                bank_account_id=payload.get("bank_account_id"),
                remarks=payload.get("remarks"),
                receipt_status=ReceiptStatus.RECEIPT_CONFIRMED if is_immediate else ReceiptStatus.RECEIPT_CREATED,
                snapshot_locked=is_immediate,
                created_by=payload.get("created_by", "system"),
                currency_code="INR",
                exchange_rate=Decimal("1.000000"),
                base_amount=receipt_amount,
            )
            self.db.add(receipt)
            self.db.flush()

            receipt_id = receipt.receipt_id
            receipt_no = receipt.receipt_no
            created_by_cached = receipt.created_by

            detail = self._create_and_validate_payment_detail(receipt.receipt_id, payload, mode_str)
            self.db.add(detail)

            allocated = Decimal("0")
            unallocated = Decimal("0")

            sales_invoice_ids = []
            if payment_type == "AGAINST_INVOICE":
                invoice_ids_raw = payload.get("invoice_ids", [])
                if not invoice_ids_raw and is_immediate:
                    raise ValidationError("invoice_ids required for AGAINST_INVOICE when auto-confirm")
                sales_invoice_ids = [str(iid).strip() for iid in invoice_ids_raw if str(iid).strip()]

            if is_immediate:
                allocated, unallocated = self._perform_allocation_and_posting(
                    receipt, payload, receipt_date, receipt_amount, payment_type, sales_invoice_ids
                )
                self._recompute_debtor_summary(client_id, company_key, receipt_date)
                audit_action = "RECEIPT_AUTO_CONFIRMED"
                status_msg = "confirmed"
            else:
                audit_action = "RECEIPT_CREATED_PENDING_APPROVAL"
                status_msg = "pending_approval"

            self._log_audit(
                receipt_id,
                audit_action,
                "RECEIPT",
                receipt_id,
                created_by_cached,
                change_description=f"Receipt created ({status_msg}) via {mode_str} - {receipt_amount}"
            )

        return {
            "status": status_msg,
            "receipt_id": receipt_id,
            "receipt_no": receipt_no,
            "amount": float(receipt_amount),
            "allocated": float(allocated),
            "unallocated": float(unallocated),
            "message": f"Receipt {receipt_no} recorded ({status_msg})"
        }

    # ────────────────────────────────────────────────────────────────
    # Approve pending receipt → confirm + post GL
    # ────────────────────────────────────────────────────────────────
    def approve_receipt(self, receipt_id: int, approved_by: str) -> ARReceipt:
        with self.db.begin():
            receipt = self.db.query(ARReceipt).filter_by(receipt_id=receipt_id).first()
            if not receipt:
                raise RecordNotFoundError(f"Receipt {receipt_id} not found")

            if receipt.receipt_status != ReceiptStatus.RECEIPT_CREATED:
                raise StateTransitionError("Only RECEIPT_CREATED can be approved")

            if receipt.receipt_mode not in PaymentModeGroup.PENDING_APPROVAL:
                raise StateTransitionError("This mode does not require approval")

            receipt_id_cached = receipt.receipt_id
            client_id = receipt.client_id
            company_key = receipt.company_key
            receipt_date = receipt.receipt_date
            receipt_amount = receipt.receipt_amount

            # TODO: Load real payment_type & invoice_ids (from JSONB or separate table)
            payment_type = "ON_ACCOUNT"  # Placeholder
            sales_invoice_ids: List[str] = []

            allocated, unallocated = self._perform_allocation_and_posting(
                receipt, {}, receipt_date, receipt_amount, payment_type, sales_invoice_ids
            )

            receipt.receipt_status = ReceiptStatus.RECEIPT_CONFIRMED
            receipt.snapshot_locked = True
            receipt.confirmed_by = approved_by
            receipt.confirmed_at = datetime.utcnow()

            self._recompute_debtor_summary(client_id, company_key, receipt_date)

            self._log_audit(
                receipt_id_cached,
                "RECEIPT_APPROVED",
                "RECEIPT",
                receipt_id_cached,
                approved_by,
                change_description=f"Receipt approved and posted - {receipt_amount}"
            )

            return receipt

    # ────────────────────────────────────────────────────────────────
    # Reject pending receipt
    # ────────────────────────────────────────────────────────────────
    def reject_receipt(self, receipt_id: int, rejected_by: str, reason: str) -> ARReceipt:
        receipt = self.db.query(ARReceipt).filter_by(receipt_id=receipt_id).first()
        if not receipt:
            raise RecordNotFoundError(f"Receipt {receipt_id} not found")

        if receipt.receipt_status != ReceiptStatus.RECEIPT_CREATED:
            raise StateTransitionError("Only pending receipts can be rejected")

        receipt.receipt_status = ReceiptStatus.RECEIPT_REVERSED  # or new REJECTED status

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

        with self.db.begin():
            debtor = self.db.query(ARDebtorAccount).filter_by(
                client_id=client_id, company_key=company_key
            ).with_for_update().first()

            if not debtor:
                raise RecordNotFoundError(f"No debtor account for client {client_id}")

            available = debtor.advance_amount if from_type == "ADVANCE" else debtor.on_account_amount

            if adjust_amount <= 0:
                raise ValidationError("Adjustment amount must be positive")
            if adjust_amount > available:
                raise ValidationError(f"Cannot adjust {adjust_amount} – only {available} available")

            invoice = self.db.query(ARInvoiceState).filter_by(
                invoice_state_id=invoice_state_id,
                client_id=client_id,
                company_key=company_key
            ).with_for_update().first()

            if not invoice:
                raise RecordNotFoundError(f"Invoice state {invoice_state_id} not found")

            if invoice.outstanding_amount <= 0:
                raise ValidationError("Invoice already fully paid")

            apply_amount = min(adjust_amount, invoice.outstanding_amount)

            invoice.outstanding_amount -= apply_amount
            invoice.received_amount += apply_amount

            invoice.payment_status = "PAID" if invoice.outstanding_amount <= 0 else "PARTIALLY_PAID"
            invoice.last_receipt_date = date.today()

            if from_type == "ADVANCE":
                debtor.advance_amount -= apply_amount
            else:
                debtor.on_account_amount -= apply_amount

            debtor.unallocated_amount = debtor.advance_amount + debtor.on_account_amount

            ledger = ARLedger(
                client_id=client_id,
                company_key=company_key,
                entry_date=date.today(),
                debit=Decimal(0),
                credit=Decimal(0),
                running_balance=debtor.outstanding_amount,
                source_type=LedgerSourceType.ADJUSTMENT,
                source_id=invoice.invoice_state_id,
                particulars=f"Manual adj to {invoice.invoice_no}",
                description=f"Adjusted {apply_amount} from {from_type} to invoice {invoice.invoice_no} - {remarks}",
            )
            self.db.add(ledger)

            audit_desc = f"Adjusted {apply_amount:.2f} to Invoice {invoice.invoice_no} from {from_type}"
            self._log_audit(
                receipt_id=None,
                action="MANUAL_ADJUSTMENT",
                entity_type="INVOICE_ADJUSTMENT",
                entity_id=invoice.invoice_state_id,
                performed_by=performed_by,
                change_description=audit_desc
            )

            adj_record = ARManualAdjustment(
                client_id=client_id,
                company_key=company_key,
                adjusted_amount=apply_amount,
                from_type=from_type,
                to_invoice_state_id=invoice.invoice_state_id,
                adjustment_date=date.today(),
                remarks=remarks,
                created_by=performed_by,
            )
            self.db.add(adj_record)

            self._recompute_debtor_summary(client_id, company_key)

            self.db.flush()

            return {
                "status": "success",
                "adjusted_amount": float(apply_amount),
                "invoice_no": invoice.invoice_no,
                "new_outstanding": float(invoice.outstanding_amount),
                "new_unallocated": float(debtor.unallocated_amount),
                "audit_description": audit_desc
            }

    # ────────────────────────────────────────────────────────────────
    # Internal Helpers (mostly unchanged, minor cleanups)
    # ────────────────────────────────────────────────────────────────
    def _create_and_validate_payment_detail(self, receipt_id: int, payload: dict, mode: str) -> ARReceiptPaymentDetail:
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
        """
        Allocation + legacy AR ledger only (no GL posting).
        Used when GL is deferred.
        """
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
                        allocated_amount=alloc_amt
                    )
                    self.db.add(alloc)

                    inv_state.received_amount += alloc_amt
                    inv_state.outstanding_amount -= alloc_amt
                    inv_state.last_receipt_date = receipt_date

                    inv_state.payment_status = "PAID" if inv_state.outstanding_amount == 0 else "PARTIALLY_PAID"

                    remaining -= alloc_amt
                    allocated_total += alloc_amt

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
        mode_str: str,                       # ← NEW: pass mode_str here
        receipt_mode_value: str              # ← NEW: pass receipt.receipt_mode.value
    ) -> Tuple[Decimal, Decimal]:
        """
        Full allocation + legacy AR ledger + GL posting (inside transaction).
        """
        remaining = amount
        allocated_total = Decimal("0")

        if payment_type == "AGAINST_INVOICE":
            if not sales_invoice_ids:
                raise ValidationError("invoice_ids required for AGAINST_INVOICE")

            inv_states = self._get_or_create_invoice_states(
                sales_invoice_ids, client_id, company_key
            )

            for inv_state in inv_states:
                if remaining <= 0:
                    break
                alloc_amt = min(remaining, inv_state.outstanding_amount)
                if alloc_amt > 0:
                    alloc = ARReceiptAllocation(
                        receipt_id=receipt.receipt_id,
                        invoice_state_id=inv_state.invoice_state_id,
                        allocated_amount=alloc_amt
                    )
                    self.db.add(alloc)

                    inv_state.received_amount += alloc_amt
                    inv_state.outstanding_amount -= alloc_amt
                    inv_state.last_receipt_date = receipt_date

                    inv_state.payment_status = "PAID" if inv_state.outstanding_amount == 0 else "PARTIALLY_PAID"

                    remaining -= alloc_amt
                    allocated_total += alloc_amt

            self.db.flush()

        if remaining > 0 or payment_type in ["ON_ACCOUNT", "ADVANCE"]:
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

        logger.info(f"[AR LEDGER] Legacy entry created for receipt {receipt.receipt_id}")

        # GL Posting (inside transaction)
        if receipt.receipt_status == ReceiptStatus.RECEIPT_CONFIRMED:
            posting_service = EventPostingService(self.db)

            context: Dict[str, Any] = {
                "client_id": client_id,
                "company_key": company_key,
                "payment_mode_name": mode_str,                  # ← now available
                "receipt_amount": amount,
                "allocated_amount": allocated_total,
                "bank_id": payload.get("bank_id"),
                "reference_id": receipt.receipt_id,
                "reference_no": receipt.receipt_no,
                "date": receipt_date,
                "event_code": "CUSTOMER_PAYMENT",
            }

            debit_account_id = self._resolve_receipt_debit_account(
                mode_name=mode_str,
                bank_id=payload.get("bank_id"),
                payload=payload
            )
            context["debit_account_id"] = debit_account_id

            if payload.get("bank_id"):
                context["bank_id"] = payload.get("bank_id")

            logger.debug(f"Current mode_str for GL context: '{mode_str}'")
            if mode_str == "CASH":
                logger.debug("Fetching payment_mode_id for CASH")
                try:
                    context["payment_mode_id"] = self._get_payment_mode_id(mode_str)
                    logger.debug(f"Successfully added payment_mode_id: {context['payment_mode_id']}")
                except ValidationError as ve:
                    logger.error(f"CASH payment mode config error: {ve}")
                    raise
            else:
                logger.debug(f"Skipping payment_mode_id fetch (non-CASH mode: {mode_str})")

            try:
                journal_result = posting_service.create_and_post_event_journal(
                    event_code="CUSTOMER_PAYMENT",
                    context=context,
                    company_id=1,
                    currency="INR",
                    exchange_rate=Decimal("1.0"),
                    performed_by_id=0,
                    performed_by_name=receipt.created_by or "system"
                )

                receipt.journal_id = journal_result["journal_id"]
                logger.info(
                    f"[GL SUCCESS] Posted for receipt {receipt.receipt_no} → JRN-{journal_result['journal_id']}"
                )

            except Exception as post_err:
                logger.error(f"[GL FAIL] Posting failed for receipt {receipt.receipt_id}: {str(post_err)}", exc_info=True)
                raise ValidationError(f"Failed to post accounting entry: {str(post_err)}")

        return allocated_total, remaining

    # ────────────────────────────────────────────────────────────────
    # Other methods (unchanged or minor cleanups)
    # ────────────────────────────────────────────────────────────────
    def _get_or_create_invoice_states(
        self, sales_ids: List[str], client_id: int, company_key: str
    ) -> List[ARInvoiceState]:
        states = []
        for sid in sales_ids:
            state = self.db.query(ARInvoiceState).filter_by(source_invoice_id=sid).first()
            if not state:
                sales_inv = self.sales_db.execute(
                    text("""
                        SELECT sh.sales_inv_id, sh.sales_inv_no, sh.invoice_date,
                               sh.final_amount, sh.client_id, sh.company_key
                        FROM sales_head sh
                        WHERE sh.sales_inv_no = :sid AND sh.approval_status = 'APPROVED'
                    """),
                    {"sid": sid}
                ).fetchone()

                if not sales_inv:
                    raise RecordNotFoundError(f"Approved invoice '{sid}' not found")

                if sales_inv.client_id != client_id:
                    raise ValidationError(f"Invoice '{sid}' belongs to different client")

                invoice_date = sales_inv.invoice_date.date() if isinstance(sales_inv.invoice_date, datetime) else sales_inv.invoice_date or date.today()
                due_date = invoice_date + timedelta(days=30)
                final_amount = Decimal(str(sales_inv.final_amount or 0))

                state = ARInvoiceState(
                    source_invoice_id=sid,
                    invoice_no=sales_inv.sales_inv_no or f"INV-{sid}",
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

            if state.outstanding_amount <= 0:
                raise ValidationError(f"Invoice '{sid}' already fully paid")

            states.append(state)
        return states

    def _recompute_debtor_summary(self, client_id: int, company_key: str, last_payment_date: date | None = None):
        debtor = self.db.query(ARDebtorAccount).filter_by(
            client_id=client_id, company_key=company_key
        ).with_for_update().first()

        if not debtor:
            debtor = ARDebtorAccount(
                client_id=client_id,
                company_key=company_key,
                credit_limit=Decimal("15000.00"),
                status="ACTIVE"
            )
            self.db.add(debtor)

            # Auto-assign AR account if missing
            ar_account = self.db.query(ChartOfAccount).filter(
                ChartOfAccount.account_type == "ASSET",
                ChartOfAccount.code.like("12%"),
                ChartOfAccount.allow_posting == True,
                ChartOfAccount.is_active == True
            ).first()

            if ar_account:
                debtor.ledger_account_id = ar_account.id
                logger.info(f"Auto-assigned AR account {ar_account.code} to client {client_id}")

        base_filter = {"client_id": client_id, "company_key": company_key}

        total_credit = self.db.query(func.coalesce(func.sum(ARReceipt.base_amount), Decimal("0"))).filter(
            ARReceipt.client_id == client_id,
            ARReceipt.company_key == company_key,
            ARReceipt.receipt_status == ReceiptStatus.RECEIPT_CONFIRMED
        ).scalar() or Decimal("0")

        total_debit = self.db.query(func.coalesce(func.sum(ARInvoiceState.invoice_amount), Decimal("0"))).filter_by(
            **base_filter
        ).scalar() or Decimal("0")

        outstanding = self.db.query(func.coalesce(func.sum(ARInvoiceState.outstanding_amount), Decimal("0"))).filter_by(
            **base_filter
        ).scalar() or Decimal("0")

        on_account = self.db.query(func.coalesce(func.sum(ARUnallocatedBalance.amount), Decimal("0"))).filter(
            ARUnallocatedBalance.client_id == client_id,
            ARUnallocatedBalance.company_key == company_key,
            ARUnallocatedBalance.balance_type == BalanceType.ON_ACCOUNT
        ).scalar() or Decimal("0")

        advance = self.db.query(func.coalesce(func.sum(ARUnallocatedBalance.amount), Decimal("0"))).filter(
            ARUnallocatedBalance.client_id == client_id,
            ARUnallocatedBalance.company_key == company_key,
            ARUnallocatedBalance.balance_type == BalanceType.ADVANCE
        ).scalar() or Decimal("0")

        debtor.total_debit = total_debit
        debtor.total_credit = total_credit
        debtor.outstanding_amount = outstanding
        debtor.on_account_amount = on_account
        debtor.advance_amount = advance
        debtor.unallocated_amount = on_account + advance

        if last_payment_date and (
            debtor.last_payment_date is None or last_payment_date > debtor.last_payment_date
        ):
            debtor.last_payment_date = last_payment_date

        logger.info(f"Debtor {client_id} recomputed: outstanding={outstanding}, credit={total_credit}")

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
        skip: int = 0,
        limit: int = 100,
    ) -> Tuple[List[ReceiptResponse], int]:
        receipts, total = self.repo.list_receipts(
            client_id=client_id,
            status=status,
            date_from=date_from,
            date_to=date_to,
            skip=skip,
            limit=limit,
        )
        return [ReceiptResponse.from_orm(r) for r in receipts], total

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

    def get_ar_aging(self, client_id: int) -> ARAging:
        invoices = self.repo.get_open_invoices_for_client(client_id)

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
        skip: int = 0,
        limit: int = 100,
    ) -> Tuple[List[dict], int]:
        receipts, total = self.repo.list_receipts(
            client_id=client_id,
            status=status,
            date_from=date_from,
            date_to=date_to,
            skip=skip,
            limit=limit,
        )

        enhanced = []
        for receipt in receipts:
            client = self.repo.get_client(receipt.client_id)
            client_name = client.client_name if client else f"Client #{receipt.client_id}"

            allocated = self.db.query(
                func.coalesce(func.sum(ARReceiptAllocation.allocated_amount), Decimal("0"))
            ).filter(
                ARReceiptAllocation.receipt_id == receipt.receipt_id
            ).scalar() or Decimal("0")

            unalloc_entry = self.db.query(ARUnallocatedBalance).filter(
                ARUnallocatedBalance.source_receipt_id == receipt.receipt_id
            ).first()

            if allocated > 0:
                payment_type = "AGAINST_INVOICE"
            elif unalloc_entry:
                payment_type = unalloc_entry.balance_type.value.replace("_", " ").title()
            else:
                payment_type = "ON_ACCOUNT"

            enhanced.append({
                "receipt_id": receipt.receipt_id,
                "receipt_no": receipt.receipt_no,
                "receipt_date": receipt.receipt_date.isoformat() if receipt.receipt_date else None,
                "client_id": receipt.client_id,
                "client_name": client_name,
                "receipt_amount": float(receipt.receipt_amount),
                "allocated_amount": float(allocated),
                "unallocated_amount": float(receipt.receipt_amount) - float(allocated),
                "receipt_mode": str(receipt.receipt_mode),
                "payment_type": payment_type,
                "receipt_status": receipt.receipt_status.value,
                "bank_reference": receipt.bank_reference,
                "remarks": receipt.remarks,
                "created_by": receipt.created_by,
            })

        return enhanced, total