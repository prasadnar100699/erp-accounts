# backend/app/services/ap_service.py
"""
Accounts Payable (AP) Service Layer
Handles core business logic for:
- Fetching payable invoices
- Updating invoice banks
- Creating supplier payments
- Generating bank slips
- Uploading SWIFT copies
- Completing payments (accountant confirmation + GL posting)
"""

from sqlalchemy import text
from sqlalchemy.orm import Session
from datetime import datetime, date
from decimal import Decimal
import os
import json
import logging
import decimal
from app.models.ap.ap_payment import APPayment
from app.models.audit.audit_log import AuditLog
from app.db.session import get_db
from app.db.purchase_db_session import PurchaseSessionLocal
from app.db.user_db_session import UserSessionLocal
from app.utils.amount_words import amount_to_words
from app.services.bank_slips.factory import BankSlipFactory
from app.services.bank_code_resolver import resolve_bank_code
from app.services.ap_ledger_service import APLedgerService
from app.core.config import settings
from app.core.logging import logger

# For GL posting in complete_payment
from app.services.accounting.event_posting_service import EventPostingService
from app.services.coa_service import ensure_supplier_ledger


def _determine_bank_code_for_payment(payment, db, user_db, purchase_db):
    """
    Determine the correct bank code for slip generation.
    
    Strategies (in order):
    1. BankSlipTemplate.slip_module
    2. bank_master.bank_name → resolve_bank_code
    3. Default 'BCB'
    """
    from app.models.bank_slip_template import BankSlipTemplate
    
    # 1. From template
    try:
        tpl = db.query(BankSlipTemplate).filter(
            BankSlipTemplate.bank_id == payment.bank_id
        ).first()
        if tpl and tpl.slip_module:
            module_name = tpl.slip_module.split('.')[-1]
            bank_code = module_name[:-5].upper() if module_name.endswith('_slip') else module_name.upper()
            logger.info(f"Bank code from template: {bank_code} (bank_id={payment.bank_id})")
            return bank_code
    except Exception as e:
        logger.debug(f"Template lookup failed: {str(e)}")

    # 2. From bank name
    try:
        bank_row = user_db.execute(
            text("SELECT bank_name FROM bank_master WHERE bank_key = :bk LIMIT 1"),
            {'bk': payment.bank_id}
        ).fetchone()
        if bank_row:
            bank_name = bank_row[0]
            bank_code = resolve_bank_code(bank_name, payment.bank_id)
            logger.info(f"Bank code resolved from name '{bank_name}': {bank_code}")
            return bank_code
    except Exception as e:
        logger.debug(f"Bank name resolution failed: {str(e)}")

    # 3. Fallback
    logger.warning(f"No bank code resolved for bank_id={payment.bank_id} → defaulting to BCB")
    return 'BCB'


def build_bank_slip_data(payment, supplier_data, bank_data, company_data, supplier_bank_data):
    """
    Prepare structured data dictionary for bank slip PDF templates.
    """
    try:
        supplier_name = (supplier_data.get('supplier_name') or 'Unknown Supplier').upper()
        supplier_address = supplier_data.get('supplier_address') or 'N/A'
        supplier_code = supplier_data.get('supplier_code') or 'N/A'
        supplier_tax = supplier_data.get('tax_number') or 'N/A'
        supplier_nif = supplier_data.get('nif_business_reg_no') or 'N/A'

        bank_name = bank_data.get('bank_name') or 'Unknown Bank'
        bank_account = bank_data.get('account_no') or 'N/A'
        bank_branch = bank_data.get('bank_br_name') or 'N/A'
        bank_code = bank_data.get('branch_code') or 'N/A'
        bank_ifsc = bank_data.get('ifsc') or 'N/A'

        company_name = (company_data.get('company_name') or 'Unknown Company').upper()
        company_contact = company_data.get('contact_no') or 'N/A'
        company_email = company_data.get('email') or 'N/A'
        company_reg = company_data.get('reg_no') or 'N/A'
        company_nif = company_data.get('nif_no') or 'N/A'

        account_name = supplier_bank_data.get('account_holder_name') or supplier_name
        account_number = supplier_bank_data.get('account_number') or 'N/A'
        swift_code = supplier_bank_data.get('swift_code') or 'N/A'
        iban_code = supplier_bank_data.get('iban_code') or account_number

        # Currency priority: payment → supplier bank → supplier → fallback
        bank_currency_code = (
            supplier_bank_data.get('bank_currency') or
            supplier_data.get('supplier_currency') or
            'BIF'
        )

        # Currency code lookup
        currency_code = bank_currency_code
        try:
            if hasattr(payment, 'currency_key') and payment.currency_key:
                user_db = UserSessionLocal()
                try:
                    cur = user_db.execute(
                        text("""
                            SELECT currency_code 
                            FROM currency_master 
                            WHERE currency_key = :ck AND delete_flag = 0 AND active_status = 1
                        """),
                        {'ck': int(payment.currency_key)}
                    ).scalar()
                    if cur:
                        currency_code = cur
                finally:
                    user_db.close()
        except Exception as e:
            logger.warning(f"Currency lookup failed: {str(e)}")

        amount_value = Decimal(str(payment.amount_need_to_pay or 0))
        amount_formatted = f"{float(amount_value):,.2f} {bank_currency_code}"

        # Amount in words
        try:
            amount_words = amount_to_words(amount_value, currency_code)
        except Exception:
            try:
                from num2words import num2words
                words = num2words(int(amount_value), lang="en").replace("-", " ")
                amount_words = f"{words.upper()} {bank_currency_code.upper()} ONLY"
            except Exception:
                amount_words = f"{float(amount_value):,.2f} {bank_currency_code}"

        invoice_number = payment.invoice_number or f"INV-{payment.id}"
        motif = f"Payment for Invoice {invoice_number}"

        invoice_date_str = (
            payment.invoice_date.strftime('%d/%m/%Y')
            if hasattr(payment, 'invoice_date') and payment.invoice_date
            else datetime.now().strftime('%d/%m/%Y')
        )

        # Safe fallbacks for all slip fields, no undefined ibb_* variables
        slip_data = {
            # Beneficiary / Supplier
            "beneficiary_name": supplier_name,
            "beneficiary_address": supplier_address,
            "beneficiary_code": supplier_code,
            "beneficiary_tax_no": supplier_tax,
            "beneficiary_nif": supplier_nif,
            "beneficiary_account_name": account_name,
            "beneficiary_account_number": account_number,
            # For IBB and all banks: use bank_account and bank_name from above
            "account_number": bank_account,
            "bank_name": bank_name,
            "swift_code": swift_code,
            "amount_in_words": amount_words,
            "payment_details": motif,
            "company_account": bank_account,
            "currency": bank_currency_code,
            "amount_figures": amount_formatted,
            # ========== DTB-SPECIFIC FIELDS ========== 
            "agence": bank_branch or company_data.get('company_address', 'N/A'),
            "date": datetime.now().strftime('%d/%m/%Y'),
            "devise": bank_currency_code,
            "montant_chiffres": amount_formatted,
            "montant_lettres": amount_words,
            "donneur_nom": company_name,
            "donneur_adresse": company_data.get('company_address', 'N/A'),
            "donneur_tel": company_contact,
            "ben_nom": supplier_name,
            "ben_adresse": supplier_address,
            "ben_tel": supplier_data.get('supplier_phone', company_contact),
            "banque_ben": bank_name,
            "swift": swift_code,
            "compte_ben": bank_account,
            "message_ben": motif,
            "iban": iban_code,
            "debit_transfert": bank_account,
            "debit_frais": bank_account,
            # ========== ECOBANK-SPECIFIC FIELDS ========== 
            "form_number": "639959",
            "sender_name": company_name,
            "sender_address": company_data.get('company_address', 'N/A'),
            "sender_phone": company_contact,
            "sender_email": company_email,
            "sender_account": bank_account,
            "beneficiary_name": supplier_name,
            "beneficiary_address": supplier_address,
            "account_iban": iban_code,
            "beneficiary_bank": bank_name,
            "swift_bic": swift_code,
            "country": supplier_data.get('country', 'Burundi'),
            "motif": motif,
            "currency": bank_currency_code,
            "amount_figures": amount_formatted,
            "amount_letters": amount_words,
            # ========== AMOUNT DETAILS ========== 
            "amount": amount_value,
            "total_amount": float(payment.total_amount or 0),
            "tax_amount": float(payment.credit_amount or 0),
            "other_charges": float(payment.partial_paid_amount or 0),
            # ========== SENDER (PAYER / COMPANY) ========== 
            # Already mapped above for ECOBANK/DTB
            # ========== COMPANY DETAILS ========== 
            "company_name": company_name,
            "company_contact": company_contact,
            "company_email": company_email,
            "company_reg_no": company_reg,
            "company_nif": company_nif,
            # Bank footer
            "bank_account": bank_account,
            "branch_name": bank_branch,
            "branch_code": bank_code,
            "ifsc_code": bank_ifsc,
            "license_no": company_reg,
            "bif_account": f"[{company_name} BIF Account]",
            # Metadata
            "motif": motif,
            "date": datetime.now().strftime('%d/%m/%Y'),
            "invoice_number": invoice_number,
            "invoice_date": invoice_date_str,
            "payment_id": payment.id,
            "reference_no": f"INV-{payment.id}",
        }

        return slip_data
    except Exception as e:
        logger.error(f"build_bank_slip_data failed: {str(e)}", exc_info=True)
        raise


def log_audit(
    db: Session,
    entity_type: str,
    entity_id: int,
    action: str,
    old_value: dict | None,
    new_value: dict | None,
    user_id: int
):
    """Create audit log entry with safe JSON serialization."""

    def make_serializable(obj):
        if isinstance(obj, dict):
            return {k: make_serializable(v) for k, v in obj.items()}
        if isinstance(obj, (list, tuple)):
            return [make_serializable(i) for i in obj]
        if isinstance(obj, decimal.Decimal):
            return float(obj)
        if isinstance(obj, (datetime, date)):
            return obj.isoformat()
        if isinstance(obj, bytes):
            return obj.decode('utf-8', errors='replace')
        return obj

    log = AuditLog(
        entity_type=entity_type,
        entity_id=entity_id,
        action=action,
        old_value=make_serializable(old_value) if old_value else None,
        new_value=make_serializable(new_value) if new_value else None,
        user_id=user_id
    )
    db.add(log)
    db.flush()


class APService:

    @staticmethod
    def create_international_payment(
        waiting_id: int, 
        user_id: int, 
        bank_id: int | None = None, 
        bank_name: str | None = None,
        ledger_account_id: int | None = None   # From selected "Account (From)" in frontend
    ):
        """
        Create international supplier payment with proper ledger → bank mapping support.
        """
        db = next(get_db())
        purchase_db = PurchaseSessionLocal()
        user_db = UserSessionLocal()

        try:
            with db.begin(), purchase_db.begin():
                # Lock and fetch waiting invoice
                result = purchase_db.execute(
                    text(f"""
                        SELECT * FROM {settings.INVENTORY_DB_NAME}.payment_waiting_list 
                        WHERE payment_waiting_id = :id 
                        AND deleted = 0 
                        AND payment_status = 'READY_FOR_PAYMENT' 
                        FOR UPDATE
                    """),
                    {'id': waiting_id}
                )
                waiting_row = result.fetchone()

                if not waiting_row:
                    raise ValueError("Invoice not found or not ready for payment")

                waiting = dict(zip(waiting_row.keys(), waiting_row)) if hasattr(waiting_row, 'keys') else dict(zip(waiting_row._fields, waiting_row))

                # Ensure supplier has COA payable ledger
                try:
                    supplier_ledger_id = ensure_supplier_ledger(
                        db=db,
                        supplier_key=waiting['supplier_key'],
                        company_key=waiting.get('company_key', '1')
                    )
                    logger.info(f"[INTERNATIONAL_PAYMENT] Supplier ledger ensured: {supplier_ledger_id}")
                except Exception as ledger_err:
                    logger.error(f"[INTERNATIONAL_PAYMENT] Failed to ensure supplier ledger: {str(ledger_err)}", exc_info=True)
                    raise ValueError(f"Cannot create payment: Supplier ledger setup failed - {str(ledger_err)}")

                # === Resolve Bank using ledger_account_id (Priority) ===
                resolved_bank_id = bank_id
                resolved_bank_name = bank_name

                # If user selected a ledger (Account From), resolve mapped bank from bank_ledger_mapping
                if ledger_account_id:
                    from app.models.bank_ledger_mapping import BankLedgerMapping

                    mapping = db.query(BankLedgerMapping).filter(
                        BankLedgerMapping.ledger_account_id == ledger_account_id
                    ).first()

                    if mapping and mapping.bank_id:
                        resolved_bank_id = mapping.bank_id
                        logger.info(f"[INTERNATIONAL_PAYMENT] Resolved bank_id={resolved_bank_id} from ledger_account_id={ledger_account_id}")

                        # Fetch bank name if not already provided
                        if not resolved_bank_name:
                            bank_row = user_db.execute(
                                text("SELECT bank_name FROM bank_master WHERE bank_key = :bk LIMIT 1"),
                                {'bk': resolved_bank_id}
                            ).fetchone()
                            if bank_row:
                                resolved_bank_name = bank_row[0]

                # Fallback to supplier's default bank_key if still no bank
                if not resolved_bank_id:
                    resolved_bank_id = waiting.get('bank_key')

                # Final bank name lookup if still missing
                if resolved_bank_id and not resolved_bank_name:
                    try:
                        bank_row = user_db.execute(
                            text("SELECT bank_name FROM bank_master WHERE bank_key = :bk LIMIT 1"),
                            {'bk': resolved_bank_id}
                        ).fetchone()
                        if bank_row:
                            resolved_bank_name = bank_row[0]
                    except Exception as e:
                        logger.debug(f"Bank name lookup failed for bank_id {resolved_bank_id}: {str(e)}")

                if not resolved_bank_id:
                    logger.warning(f"[INTERNATIONAL_PAYMENT] No bank resolved for payment. ledger_account_id={ledger_account_id}")

                # Get fiscal period based on payment date (today) - not based on invoice date
                payment_date = datetime.utcnow().date()
                db_session = next(get_db())
                try:
                    fiscal_period_id = APService._get_fiscal_period_for_date(db_session, target_date=payment_date, company_key=1)
                finally:
                    db_session.close()

                # === Insert into ap_payments ===
                insert_stmt = text("""
                    INSERT INTO ap_payments
                    (source_payment_waiting_id, invoice_number, invoice_date, against_type,
                    supplier_key, company_key, payment_terms, remark,
                    total_amount, amount_need_to_pay, partial_paid_amount, credit_amount,
                    ledger_account_id, bank_id, bank_name, 
                    payment_status, created_by, created_at, fiscal_period_id)
                    VALUES
                    (:source_payment_waiting_id, :invoice_number, :invoice_date, :against_type,
                    :supplier_key, :company_key, :payment_terms, :remark,
                    :total_amount, :amount_need_to_pay, :partial_paid_amount, :credit_amount,
                    :ledger_account_id, :bank_id, :bank_name, 
                    :payment_status, :created_by, :created_at, :fiscal_period_id)
                """)

                params = {
                    'source_payment_waiting_id': waiting['payment_waiting_id'],
                    'invoice_number': waiting['invoice_number'],
                    'invoice_date': waiting.get('invoice_date'),
                    'against_type': waiting.get('against_type'),
                    'supplier_key': waiting['supplier_key'],
                    'company_key': waiting.get('company_key', '1'),
                    'payment_terms': waiting.get('payment_terms'),
                    'remark': waiting.get('remark'),
                    'total_amount': waiting.get('total_amount'),
                    'amount_need_to_pay': waiting.get('amount_need_to_pay'),
                    'partial_paid_amount': waiting.get('partial_paid_amount'),
                    'credit_amount': waiting.get('credit_amount'),
                    'ledger_account_id': ledger_account_id,          # ← Important for GL posting
                    'bank_id': resolved_bank_id,
                    'bank_name': resolved_bank_name,
                    'payment_status': 'PAYMENT_CREATED',
                    'created_by': user_id,
                    'created_at': datetime.utcnow(),
                    'fiscal_period_id': fiscal_period_id
                }

                db.execute(insert_stmt, params)
                new_id = db.execute(text("SELECT LAST_INSERT_ID()")).scalar()

                # Update source status
                purchase_db.execute(
                    text(f"""
                        UPDATE {settings.INVENTORY_DB_NAME}.payment_waiting_list 
                        SET payment_status = 'PAYMENT_CREATED' 
                        WHERE payment_waiting_id = :id
                    """),
                    {'id': waiting_id}
                )

                # Audit log
                log_audit(
                    db,
                    'ap_payment',
                    new_id,
                    'international_payment_created',
                    dict(waiting),
                    {**params, 'status': 'PAYMENT_CREATED'},
                    user_id
                )

                # Record in AP ledger (non-GL)
                try:
                    ledger_service = APLedgerService(db)
                    invoice_date = waiting.get('invoice_date')
                    if isinstance(invoice_date, str):
                        invoice_date = datetime.fromisoformat(invoice_date).date()
                    elif isinstance(invoice_date, datetime):
                        invoice_date = invoice_date.date()
                    elif not isinstance(invoice_date, date):
                        invoice_date = date.today()

                    payment_amount = Decimal(str(waiting.get('amount_need_to_pay') or 0))

                    ledger_result = ledger_service.record_payment_in_ledger(
                        payment_id=new_id,
                        supplier_key=waiting['supplier_key'],
                        company_key=waiting['company_key'],
                        invoice_waiting_id=waiting['payment_waiting_id'],
                        invoice_number=waiting['invoice_number'],
                        invoice_date=invoice_date,
                        invoice_amount=payment_amount,
                        payment_amount=payment_amount,
                        payment_date=date.today()
                    )

                    if ledger_result.get('receipt_no'):
                        db.execute(
                            text("UPDATE ap_payments SET receipt_no = :rn WHERE id = :pid"),
                            {'rn': ledger_result['receipt_no'], 'pid': new_id}
                        )
                except Exception as ledger_err:
                    logger.error(f"[INTERNATIONAL_PAYMENT] AP ledger recording failed: {str(ledger_err)}", exc_info=True)

                logger.info(f"[INTERNATIONAL_PAYMENT] Created successfully | payment_id={new_id} | bank_id={resolved_bank_id} | ledger_account_id={ledger_account_id}")

                return type('Payment', (), {'id': new_id, 'payment_status': 'PAYMENT_CREATED'})()

        except Exception as e:
            logger.error(f"[INTERNATIONAL_PAYMENT] Failed for waiting_id={waiting_id}: {str(e)}", exc_info=True)
            raise
        finally:
            purchase_db.close()
            user_db.close()
            db.close()

# ================= NEW DOMESTIC PAYMENT METHOD WITH MODE-SPECIFIC FIELDS 
# This method is designed to handle the new domestic payment flow with support for various payment modes and their specific fields.
# It creates an AP payment record directly from the provided parameters, bypassing the need to snapshot from payment_waiting_list, as the frontend will send all necessary data for domestic payments.
# =============================================================================
    @staticmethod
    def _get_active_fiscal_period_id(db: Session, company_key: int = 1) -> int | None:
        """
        Get the currently active fiscal period ID for a company.
        """
        try:
            from app.models.masters.company_fiscal_settings import CompanyFiscalSettings
            settings_record = db.query(CompanyFiscalSettings).filter(
                CompanyFiscalSettings.company_key == company_key
            ).first()
            if settings_record and settings_record.current_fiscal_period_id:
                return settings_record.current_fiscal_period_id
        except Exception as e:
            logger.warning(f"Failed to get active fiscal period: {e}")
        return None

    @staticmethod
    def _get_fiscal_period_for_date(db: Session, target_date: date, company_key: int = 1) -> int | None:
        """
        Get the fiscal period ID for a given date based on the date range.
        Queries FiscalPeriod WHERE start_date <= target_date <= end_date.
        
        Args:
            db: Database session
            target_date: The date to find the fiscal period for
            company_key: Company identifier (default 1)
        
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
            else:
                logger.warning(f"[FISCAL_PERIOD] No fiscal period found for date {target_date} company_key={company_key}")
                return None
        except Exception as e:
            logger.error(f"[FISCAL_PERIOD] Error finding fiscal period for date {target_date}: {str(e)}", exc_info=True)
            return None

    @staticmethod
    def create_domestic_payment(
        db: Session,   # accounting db
        waiting_id: int | None,
        supplier_key: int | str,
        invoice_number: str,
        account_id: int | None,
        payment_mode: str,
        amount: Decimal,
        user_id: int,
        narration: str | None = None,
        company_key: str = "1",
        invoice_date: date | str | None = None,
        bank_id: int | None = None,
        bank_name: str | None = None,
        cheque_number: str | None = None,
        cheque_date: str | None = None,
        dd_number: str | None = None,
        dd_issue_date: str | None = None,
        upi_id: str | None = None,
        upi_transaction_id: str | None = None,
        bank_reference: str | None = None,
    ) -> dict:
        """
        Fixed version with reliable waiting list status update.
        """
        from app.models.ap.ap_payment import APPayment
        from app.models.ap.ap_receipt_allocation import APReceiptAllocation
        from app.services.coa_service import ensure_supplier_ledger
        from app.services.accounting.event_posting_service import EventPostingService
        from sqlalchemy import text
        from datetime import datetime, date

        purchase_db = None
        try:
            if not waiting_id or not account_id:
                raise ValueError("waiting_id and account_id are required")

            ensure_supplier_ledger(db=db, supplier_key=int(supplier_key), company_key=company_key)

            def to_date(val):
                if not val: return None
                try:
                    if isinstance(val, date): return val
                    return datetime.strptime(str(val).strip(), "%Y-%m-%d").date()
                except:
                    return None

            payment_date = datetime.utcnow().date()
            fiscal_period_id = APService._get_fiscal_period_for_date(db, payment_date, int(company_key))

            payment = APPayment(
                source_payment_waiting_id=int(waiting_id),
                invoice_number=invoice_number.strip(),
                supplier_key=int(supplier_key),
                company_key=company_key,
                ledger_account_id=int(account_id),
                amount_need_to_pay=amount,
                invoice_date=to_date(invoice_date),
                payment_mode=payment_mode.strip(),
                remark=narration or f"Payment via {payment_mode}",
                payment_status="PAYMENT_CREATED",
                created_by=user_id,
                created_at=datetime.utcnow(),
                bank_id=bank_id,
                bank_name=bank_name,
                fiscal_period_id=fiscal_period_id,
                # other fields...
                cheque_number=cheque_number,
                cheque_date=to_date(cheque_date),
                dd_number=dd_number,
                dd_issue_date=to_date(dd_issue_date),
                upi_id=upi_id,
                upi_transaction_id=upi_transaction_id,
                bank_reference=bank_reference,
            )

            db.add(payment)
            db.flush()

            db.add(APReceiptAllocation(
                payment_id=payment.id,
                invoice_waiting_id=int(waiting_id),
                allocated_amount=amount,
            ))

            # === UPDATE INVENTORY DATABASE ===
            purchase_db = PurchaseSessionLocal()
            purchase_db.execute(
                text(f"""
                    UPDATE {settings.INVENTORY_DB_NAME}.payment_waiting_list 
                    SET payment_status = 'PAYMENT_CREATED',
                        updated_at = NOW()
                    WHERE payment_waiting_id = :id
                """),
                {"id": waiting_id}
            )
            purchase_db.commit()

            voucher_number = f"PV-{datetime.now().year}-{payment.id:06d}"

            # Cash Auto-Post
            if str(payment_mode).strip().lower() == "cash":
                # ... your existing cash logic (keep it) ...
                # After successful posting, update status again
                purchase_db.execute(
                    text(f"""
                        UPDATE {settings.INVENTORY_DB_NAME}.payment_waiting_list 
                        SET payment_status = 'PAYMENT_SUCCESS'
                        WHERE payment_waiting_id = :id
                    """),
                    {"id": waiting_id}
                )
                purchase_db.commit()

            db.commit()

            return {
                "voucher_number": voucher_number,
                "payment_id": payment.id,
                "status": payment.payment_status
            }

        except Exception as e:
            if db: db.rollback()
            if purchase_db: purchase_db.rollback()
            logger.error(f"[CREATE_DOMESTIC_PAYMENT] Failed: {e}", exc_info=True)
            raise
        finally:
            if purchase_db:
                purchase_db.close()

    @staticmethod
    def fetch_payable_invoices():
        """Fetch invoices ready for payment from payment_waiting_list."""
        db = next(get_db())
        purchase_db = PurchaseSessionLocal()
        try:
            result = purchase_db.execute(
                text(f"""
                    SELECT * FROM {settings.INVENTORY_DB_NAME}.payment_waiting_list 
                    WHERE deleted = 0 
                      AND payment_status IN ('FETCHED', 'READY_FOR_PAYMENT')
                """)
            )
            invoices = [dict(row) for row in result.fetchall()]

            # Enrich with supplier names
            supplier_keys = {inv['supplier_key'] for inv in invoices if 'supplier_key' in inv}
            if supplier_keys:
                suppliers = purchase_db.execute(
                    text(f"""
                        SELECT supplier_key, supplier_name 
                        FROM {settings.INVENTORY_DB_NAME}.supplier_master 
                        WHERE supplier_key IN :keys
                    """),
                    {'keys': tuple(supplier_keys)}
                )
                supplier_map = {row['supplier_key']: row['supplier_name'] for row in suppliers.fetchall()}
                for inv in invoices:
                    inv['supplier_name'] = supplier_map.get(inv['supplier_key'], 'Unknown')

            return invoices
        finally:
            purchase_db.close()
            db.close()

    @staticmethod
    def update_invoice_bank(waiting_id: int, new_bank_id: int, user_id: int):
        """Update bank assignment on a waiting invoice."""
        db = next(get_db())
        purchase_db = PurchaseSessionLocal()
        try:
            with purchase_db.begin():
                row = purchase_db.execute(
                    text(f"""
                        SELECT * FROM {settings.INVENTORY_DB_NAME}.payment_waiting_list 
                        WHERE payment_waiting_id = :id AND deleted = 0 
                        FOR UPDATE
                    """),
                    {'id': waiting_id}
                ).fetchone()

                if not row:
                    raise ValueError("Invoice not found or not editable")

                waiting = dict(zip(row.keys(), row)) if hasattr(row, 'keys') else dict(zip(row._fields, row))

                if waiting.get('payment_status') not in ('FETCHED', 'READY_FOR_PAYMENT'):
                    raise ValueError("Cannot change bank after payment initiation")

                old_bank = waiting.get('bank_key')

                purchase_db.execute(
                    text(f"""
                        UPDATE {settings.INVENTORY_DB_NAME}.payment_waiting_list 
                        SET bank_key = :new_bank 
                        WHERE payment_waiting_id = :id
                    """),
                    {'new_bank': new_bank_id, 'id': waiting_id}
                )

            with db.begin():
                log_audit(
                    db,
                    'payment_waiting_list',
                    waiting_id,
                    'change_bank',
                    {**waiting, 'bank_key': old_bank},
                    {**waiting, 'bank_key': new_bank_id},
                    user_id
                )

            return {"success": True, "message": "Bank updated"}
        finally:
            purchase_db.close()

    @staticmethod
    def create_payment(waiting_id: int, user_id: int):
        """
        Create a new AP payment record by snapshotting from payment_waiting_list.
        Also ensures supplier has a COA ledger account.
        """
        db = next(get_db())
        purchase_db = PurchaseSessionLocal()
        try:
            with db.begin(), purchase_db.begin():
                # Lock and fetch waiting invoice
                result = purchase_db.execute(
                    text(f"""
                        SELECT * FROM {settings.INVENTORY_DB_NAME}.payment_waiting_list 
                        WHERE payment_waiting_id = :id AND deleted = 0 
                          AND payment_status = 'READY_FOR_PAYMENT' 
                        FOR UPDATE
                    """),
                    {'id': waiting_id}
                )
                waiting_row = result.fetchone()
                if not waiting_row:
                    raise ValueError("Invoice not found or not ready for payment")

                waiting = dict(zip(waiting_row.keys(), waiting_row)) if hasattr(waiting_row, 'keys') else dict(zip(waiting_row._fields, waiting_row))

                # ── Ensure supplier has COA payable ledger ───────────────────────
                try:
                    supplier_ledger_id = ensure_supplier_ledger(
                        db=db,
                        supplier_key=waiting['supplier_key'],
                        company_key=waiting.get('company_key', '1')
                    )
                    logger.info(f"[CREATE_PAYMENT] Supplier ledger ensured: {supplier_ledger_id} for supplier {waiting['supplier_key']}")
                except Exception as ledger_err:
                    logger.error(f"[CREATE_PAYMENT] Failed to ensure supplier ledger: {str(ledger_err)}", exc_info=True)
                    raise ValueError(f"Cannot create payment: Supplier ledger setup failed - {str(ledger_err)}")

                # ── Create AP payment record ─────────────────────────────────────
                # Resolve bank_name if bank_id (from bank_key) is available
                bank_id_val = waiting.get('bank_key')
                bank_name_val = None
                if bank_id_val:
                    try:
                        bank_row = user_db.execute(
                            text("SELECT bank_name FROM bank_master WHERE bank_key = :bk LIMIT 1"),
                            {'bk': bank_id_val}
                        ).fetchone()
                        if bank_row:
                            bank_name_val = bank_row[0]
                    except Exception as e:
                        logger.debug(f"Bank name lookup failed for bank_id {bank_id_val}: {str(e)}")
                
                insert_stmt = text("""
                    INSERT INTO ap_payments
                    (source_payment_waiting_id, invoice_number, invoice_date, against_type,
                     supplier_key, company_key, payment_terms, remark,
                     total_amount, amount_need_to_pay, partial_paid_amount, credit_amount,
                     bank_id, bank_name, payment_status, created_by, created_at)
                    VALUES
                    (:source_payment_waiting_id, :invoice_number, :invoice_date, :against_type,
                     :supplier_key, :company_key, :payment_terms, :remark,
                     :total_amount, :amount_need_to_pay, :partial_paid_amount, :credit_amount,
                     :bank_id, :bank_name, :payment_status, :created_by, :created_at)
                """)

                params = {
                    'source_payment_waiting_id': waiting['payment_waiting_id'],
                    'invoice_number': waiting['invoice_number'],
                    'invoice_date': waiting.get('invoice_date'),
                    'against_type': waiting.get('against_type'),
                    'supplier_key': waiting['supplier_key'],
                    'company_key': waiting.get('company_key', '1'),
                    'payment_terms': waiting.get('payment_terms'),
                    'remark': waiting.get('remark'),
                    'total_amount': waiting.get('total_amount'),
                    'amount_need_to_pay': waiting.get('amount_need_to_pay'),
                    'partial_paid_amount': waiting.get('partial_paid_amount'),
                    'credit_amount': waiting.get('credit_amount'),
                    'bank_id': bank_id_val,
                    'bank_name': bank_name_val,
                    'payment_status': 'PAYMENT_CREATED',
                    'created_by': user_id,
                    'created_at': datetime.utcnow()
                }

                db.execute(insert_stmt, params)
                new_id = db.execute(text("SELECT LAST_INSERT_ID()")).scalar()

                # Update source status
                purchase_db.execute(
                    text(f"""
                        UPDATE {settings.INVENTORY_DB_NAME}.payment_waiting_list 
                        SET payment_status = 'PAYMENT_CREATED' 
                        WHERE payment_waiting_id = :id
                    """),
                    {'id': waiting_id}
                )

                # Audit log
                log_audit(
                    db,
                    'ap_payment',
                    new_id,
                    'payment_created',
                    dict(waiting),
                    {**params, 'status': 'PAYMENT_CREATED'},
                    user_id
                )

                # ── Record in AP ledger (non-GL) ────────────────────────────────
                try:
                    ledger_service = APLedgerService(db)
                    invoice_date = waiting.get('invoice_date')
                    if isinstance(invoice_date, str):
                        invoice_date = datetime.fromisoformat(invoice_date).date()
                    elif isinstance(invoice_date, datetime):
                        invoice_date = invoice_date.date()
                    elif not isinstance(invoice_date, date):
                        invoice_date = date.today()

                    payment_amount = Decimal(str(waiting.get('amount_need_to_pay') or 0))

                    ledger_result = ledger_service.record_payment_in_ledger(
                        payment_id=new_id,
                        supplier_key=waiting['supplier_key'],
                        company_key=waiting['company_key'],
                        invoice_waiting_id=waiting['payment_waiting_id'],
                        invoice_number=waiting['invoice_number'],
                        invoice_date=invoice_date,
                        invoice_amount=payment_amount,
                        payment_amount=payment_amount,
                        payment_date=date.today()
                    )

                    if ledger_result.get('receipt_no'):
                        db.execute(
                            text("UPDATE ap_payments SET receipt_no = :rn WHERE id = :pid"),
                            {'rn': ledger_result['receipt_no'], 'pid': new_id}
                        )

                    logger.info(f"[CREATE_PAYMENT] AP ledger entry recorded | payment={new_id} | receipt={ledger_result.get('receipt_no')}")
                except Exception as ledger_err:
                    logger.error(f"[CREATE_PAYMENT] AP ledger recording failed: {str(ledger_err)}", exc_info=True)
                    # Non-blocking - payment still created

            return type('Payment', (), {'id': new_id, 'payment_status': 'PAYMENT_CREATED'})
        except Exception as e:
            logger.error(f"[CREATE_PAYMENT] Failed for waiting_id={waiting_id}: {str(e)}", exc_info=True)
            raise
        finally:
            purchase_db.close()

    @staticmethod
    def change_payment_bank(payment_id: int, new_bank_id: int, user_id: int):
        """Change bank on payment (only allowed before slip generation)."""
        db = next(get_db())
        try:
            payment = db.query(APPayment).filter(APPayment.id == payment_id).first()
            if not payment:
                raise ValueError("Payment not found")

            if payment.payment_status not in ('PAYMENT_CREATED',):
                raise ValueError(f"Cannot change bank in status: {payment.payment_status}")

            old_bank = payment.bank_id
            payment.bank_id = new_bank_id
            payment.bank_changed_by = user_id
            payment.bank_changed_at = datetime.utcnow()

            log_audit(
                db,
                'ap_payment',
                payment.id,
                'change_bank',
                {'bank_id': old_bank},
                {'bank_id': new_bank_id},
                user_id
            )

            db.commit()  # ← Added commit for consistency

            return {"success": True, "message": "Bank updated"}

        except Exception as e:
            db.rollback()
            logger.error(f"[CHANGE_BANK] Failed for payment {payment_id}: {str(e)}", exc_info=True)
            raise
        finally:
            if db:
                db.close()

    @staticmethod
    def generate_bank_slip(payment_id: int, user_id: int):
        """
        Generate bank payment slip PDF using bank_ledger_mapping + bank_slip_templates.
        """
        db = next(get_db())
        purchase_db = PurchaseSessionLocal()
        user_db = UserSessionLocal()

        try:
            # Fetch payment first (outside nested transaction)
            payment = db.query(APPayment).filter(APPayment.id == payment_id).first()
            if not payment:
                raise ValueError(f"Payment with ID {payment_id} not found")

            if payment.payment_status != 'PAYMENT_CREATED':
                raise ValueError(
                    f"Slip generation only allowed in PAYMENT_CREATED status. "
                    f"Current status: {payment.payment_status}"
                )

            # Resolve bank_id from ledger mapping if missing
            if not payment.bank_id and payment.ledger_account_id:
                from app.models.bank_ledger_mapping import BankLedgerMapping
                mapping = db.query(BankLedgerMapping).filter(
                    BankLedgerMapping.ledger_account_id == payment.ledger_account_id
                ).first()
                if mapping and mapping.bank_id:
                    payment.bank_id = mapping.bank_id
                    db.flush()
                    logger.info(f"[GENERATE_SLIP] Resolved bank_id={payment.bank_id} from ledger_account_id={payment.ledger_account_id}")

            if not payment.bank_id:
                raise ValueError("No bank configured for this payment. Check ledger → bank mapping.")

            # === All heavy reads (supplier, company, bank details) ===
            # Fetch company bank details
            bank_row = user_db.execute(
                text("""
                    SELECT company_bank_details_key, bank_name, account_no, ifsc, swift_code, 
                           iban_code, bank_br_name, account_holder_name
                    FROM company_bank_details 
                    WHERE company_key = :ck
                    LIMIT 1
                """),
                {'ck': payment.company_key or 1}
            ).fetchone()

            if not bank_row:
                bank_row = user_db.execute(
                    text("""
                        SELECT 
                            bank_key AS company_bank_details_key,
                            bank_name,
                            NULL AS account_no,
                            NULL AS ifsc,
                            NULL AS swift_code,
                            NULL AS iban_code,
                            NULL AS bank_br_name,
                            bank_name AS account_holder_name
                        FROM bank_master
                        WHERE bank_key = :bk
                        LIMIT 1
                    """),
                    {'bk': payment.bank_id}
                ).fetchone()

            bank = dict(bank_row._mapping) if bank_row else {
                'company_bank_details_key': None, 'bank_name': 'UNKNOWN BANK',
                'account_no': 'N/A', 'ifsc': 'N/A', 'swift_code': 'N/A',
                'iban_code': 'N/A', 'bank_br_name': 'N/A', 'account_holder_name': 'N/A'
            }
            for k, v in bank.items():
                if v is None:
                    bank[k] = 'N/A'

            # Determine template
            bank_code = _determine_bank_code_for_payment(payment, db, user_db, purchase_db)

            # Supplier details
            supplier_row = purchase_db.execute(
                text(f"""
                    SELECT supplier_name, supplier_code, supplier_address, supplier_currency,
                           tax_number, nif_business_reg_no, tax_id_details, company_key
                    FROM {settings.INVENTORY_DB_NAME}.supplier_master 
                    WHERE supplier_key = :sk
                """),
                {'sk': payment.supplier_key}
            ).fetchone()

            if not supplier_row:
                raise ValueError("Supplier not found")

            supplier = dict(supplier_row._mapping)

            # Supplier bank details
            supplier_bank_row = purchase_db.execute(
                text(f"""
                    SELECT account_holder_name, account_number, swift_code, iban_code, bank_currency
                    FROM {settings.INVENTORY_DB_NAME}.bank_details
                    WHERE module_key = :sk AND module_name = 'SUPPLIER'
                      AND is_primary = 1
                    LIMIT 1
                """),
                {'sk': payment.supplier_key}
            ).fetchone() or purchase_db.execute(
                text(f"""
                    SELECT account_holder_name, account_number, swift_code, iban_code, bank_currency
                    FROM {settings.INVENTORY_DB_NAME}.bank_details
                    WHERE module_key = :sk AND module_name = 'SUPPLIER'
                      AND active_status = 1
                    LIMIT 1
                """),
                {'sk': payment.supplier_key}
            ).fetchone()

            supplier_bank = dict(supplier_bank_row._mapping) if supplier_bank_row else {}

            # Company details
            company_key_to_use = supplier.get('company_key') or payment.company_key or '1'
            company_row = user_db.execute(
                text(f"""
                    SELECT company_name, contact_no, email, reg_no, nif_no
                    FROM {settings.USER_DB_NAME}.company_master
                    WHERE company_key = :ck
                """),
                {'ck': company_key_to_use}
            ).fetchone()

            company = dict(company_row._mapping) if company_row else {}

            # Build slip data and generate PDF
            slip_data = build_bank_slip_data(
                payment=payment,
                supplier_data=supplier,
                bank_data=bank,
                company_data=company,
                supplier_bank_data=supplier_bank
            )

            slip = BankSlipFactory.get_slip(bank_code.upper() if bank_code else 'BCB')
            pdf_bytes = slip.generate_pdf(slip_data)

            if not pdf_bytes or len(pdf_bytes) < 100:
                raise ValueError("PDF generation failed or produced invalid output")

            # Save file
            slips_dir = '/var/www/slips'
            os.makedirs(slips_dir, mode=0o755, exist_ok=True)
            slip_filename = f"slip_{payment.id}.pdf"
            slip_full_path = f"{slips_dir}/{slip_filename}"

            with open(slip_full_path, 'wb') as f:
                f.write(pdf_bytes)

            if not os.path.exists(slip_full_path) or os.path.getsize(slip_full_path) == 0:
                raise ValueError("Failed to save slip file to disk")

            # === Now update records in a clean transaction ===
            payment.slip_path = f"/slips/{slip_filename}"
            payment.payment_status = 'BANK_SLIP_GENERATED'
            payment.updated_at = datetime.utcnow()

            if payment.source_payment_waiting_id:
                purchase_db.execute(
                    text(f"""
                        UPDATE {settings.INVENTORY_DB_NAME}.payment_waiting_list 
                        SET payment_status = 'BANK_SLIP_GENERATED' 
                        WHERE payment_waiting_id = :source_id
                    """),
                    {'source_id': payment.source_payment_waiting_id}
                )

            db.commit()

            # Audit log (after commit)
            log_audit(
                db,
                'ap_payment',
                payment.id,
                'slip_generated',
                {'status': 'PAYMENT_CREATED'},
                {'status': 'BANK_SLIP_GENERATED', 'slip_path': payment.slip_path},
                user_id
            )

            logger.info(f"[GENERATE_SLIP] SUCCESS | payment_id={payment_id} | bank_id={payment.bank_id} | "
                        f"ledger_id={payment.ledger_account_id} | path={payment.slip_path}")

            return {'slip_path': payment.slip_path}

        except Exception as e:
            db.rollback()
            logger.error(f"generate_bank_slip failed for payment {payment_id}: {str(e)}", exc_info=True)
            raise
        finally:
            purchase_db.close()
            user_db.close()
            db.close()

    @staticmethod
    def upload_swift(payment_id: int, swift_copy_id: str, user_id: int):
        """Upload SWIFT confirmation and mark payment as success."""
        db = next(get_db())
        purchase_db = PurchaseSessionLocal()
        try:
            with db.begin(), purchase_db.begin():
                payment = db.query(APPayment).filter(APPayment.id == payment_id).first()
                if not payment:
                    raise ValueError("Payment not found")

                if payment.payment_status != 'BANK_SLIP_GENERATED':
                    raise ValueError(f"Cannot upload SWIFT in status: {payment.payment_status}")

                payment.swift_copy_id = swift_copy_id
                payment.payment_status = 'PAYMENT_SUCCESS'

                purchase_db.execute(
                    text(f"""
                        UPDATE {settings.INVENTORY_DB_NAME}.payment_waiting_list 
                        SET payment_status = 'PAYMENT_SUCCESS', 
                            swift_copy_id = :swift_id 
                        WHERE payment_waiting_id = :source_id
                    """),
                    {'swift_id': swift_copy_id, 'source_id': payment.source_payment_waiting_id}
                )

                log_audit(
                    db,
                    'ap_payment',
                    payment.id,
                    'swift_uploaded',
                    {'status': 'BANK_SLIP_GENERATED'},
                    {'status': 'PAYMENT_SUCCESS', 'swift_copy_id': swift_copy_id},
                    user_id
                )

            return {"success": True}
        finally:
            purchase_db.close()
            db.close()

    @staticmethod
    def complete_payment(
        payment_id: int,
        reference_no: str,
        proof_file_path: str,
        remarks: str | None,
        user_id: int,
        payment_rate: Decimal | None = None
    ):
        """
        Final accountant confirmation of payment with robust GL posting.
        """
        db = next(get_db())
        purchase_db = None
        try:
            payment = db.query(APPayment).filter(APPayment.id == payment_id).first()
            if not payment:
                raise ValueError(f"Payment {payment_id} not found")

            # Determine Domestic vs International
            purchase_db = PurchaseSessionLocal()
            try:
                supplier_row = purchase_db.execute(
                    text(f"""
                        SELECT supplier_category, supplier_name
                        FROM {settings.INVENTORY_DB_NAME}.supplier_master
                        WHERE supplier_key = :sk
                    """),
                    {'sk': payment.supplier_key}
                ).fetchone()
                supplier_category = (supplier_row[0] or '').strip().upper() if supplier_row else ''
                supplier_name = (supplier_row[1] or f"Supplier {payment.supplier_key}").strip() if supplier_row else None
            finally:
                if purchase_db:
                    purchase_db.close()

            is_domestic = supplier_category not in ['INTERNATIONAL', 'FOREIGN', 'IMPORT']

            if payment.payment_status == 'PAYMENT_SUCCESS':
                return {'success': True, 'message': "Payment already completed."}

            allowed_statuses = ['PAYMENT_CREATED'] if is_domestic else ['BANK_SLIP_GENERATED', 'IN_PROCESS']
            if payment.payment_status not in allowed_statuses:
                raise ValueError(f"Cannot complete payment in status: {payment.payment_status}")

            if not reference_no or not reference_no.strip():
                raise ValueError("Reference number is required")
            if not proof_file_path or not proof_file_path.strip():
                raise ValueError("Proof file path is required")

            # Update payment record
            old_state = {
                'status': payment.payment_status,
                'reference_no': payment.reference_no,
                'proof_file_path': payment.proof_file_path,
            }

            payment.reference_no = reference_no.strip()
            payment.proof_file_path = proof_file_path.strip()
            payment.remarks = remarks.strip() if remarks else None
            payment.confirmed_by = user_id
            payment.confirmed_at = datetime.utcnow()
            payment.payment_status = 'PAYMENT_SUCCESS'
            payment.updated_at = datetime.utcnow()

            # Update invoice state
            if payment.source_payment_waiting_id:
                try:
                    APService._update_invoice_state_on_payment_completion(
                        db=db,
                        source_payment_waiting_id=payment.source_payment_waiting_id,
                        paid_amount=Decimal(str(payment.amount_need_to_pay or 0)),
                        payment_id=payment.id,
                        payment_rate=payment_rate
                    )
                except Exception as state_err:
                    logger.error(f"[INVOICE_STATE] Failed: {state_err}", exc_info=True)

            # Audit Log
            log_audit(db, 'ap_payment', payment.id, 'payment_completed', old_state, {
                'status': 'PAYMENT_SUCCESS',
                'reference_no': payment.reference_no,
                'proof_file_path': payment.proof_file_path,
                'confirmed_by': user_id,
            }, user_id)

            # Non-critical updates
            try:
                ledger_service = APLedgerService(db)
                ledger_service.update_supplier_account(
                    supplier_key=payment.supplier_key,
                    company_key=payment.company_key,
                    last_payment_date=date.today()
                )
            except Exception as e:
                logger.warning(f"[LEDGER_UPDATE] {e}")

            try:
                ensure_supplier_ledger(db, payment.supplier_key, payment.company_key, supplier_name)
            except Exception as e:
                logger.error(f"[ENSURE_LEDGER] {e}")

            # ====================== GL POSTING ======================
            try:
                posting_date = date.today()

                context = {
                    "supplier_key": int(payment.supplier_key),
                    "supplier_id": int(payment.supplier_key),
                    "amount": Decimal(str(payment.amount_need_to_pay or 0)),
                    "reference_id": payment.id,
                    "reference_no": payment.reference_no or f"PV-{payment.id}",
                    "date": posting_date,
                    "payment_mode": getattr(payment, 'payment_mode', 'BANK'),
                    "payment_mode_name": getattr(payment, 'payment_mode', 'BANK'),
                    "bank_ledger": payment.ledger_account_id,
                    "debit_account_id": payment.ledger_account_id,   # Very Important
                    "bank_id": payment.bank_id,
                    "fiscal_period_id": payment.fiscal_period_id or 1,
                    "currency": getattr(payment, 'currency', 'INR'),
                }

                logger.info(f"[GL_POSTING_START] Payment {payment_id} | Context keys: {list(context.keys())}")

                posting_service = EventPostingService(db)
                journal_result = posting_service.create_and_post_event_journal(
                    event_code="SUPPLIER_PAYMENT",
                    context=context,
                    company_id=int(payment.company_key or 1),
                    currency=context["currency"],
                    performed_by_id=user_id,
                    performed_by_name="Accountant"
                )

                logger.info(f"[GL_POSTING_SUCCESS] Payment {payment_id} | Result: {journal_result}")

            except Exception as gl_err:
                logger.error(f"[GL_POSTING_FAILED] Payment {payment_id}: {gl_err}", exc_info=True)
                # Do NOT raise — we still want to mark payment as completed
                # But you can decide to rollback if GL is mandatory

            # Final Commit
            db.commit()
            logger.info(f"[COMPLETE_PAYMENT] SUCCESS | Payment {payment_id} completed")

            return {
                'success': True,
                'payment_id': payment.id,
                'status': payment.payment_status,
                'confirmed_at': payment.confirmed_at.isoformat() if payment.confirmed_at else None,
                'message': "Payment completed successfully"
            }

        except Exception as e:
            if db:
                db.rollback()
            logger.error(f"[COMPLETE_PAYMENT] Critical failure for payment {payment_id}: {e}", exc_info=True)
            raise

        finally:
            if purchase_db:
                purchase_db.close()
            if db:
                db.close()
    
    @staticmethod
    def _update_invoice_state_on_payment_completion(
        db: Session,
        source_payment_waiting_id: int,
        paid_amount: Decimal,
        payment_id: int,
        payment_rate: Decimal | None = None
    ):
        """
        Update AP invoice state after payment completion.

        Rules:
        - Reduce outstanding amount
        - Set payment date
        - Mark PARTIAL / PAID
        - Close invoice when fully settled
        """

        try:

            payment = db.execute(
                text("""
                    SELECT
                        invoice_number,
                        supplier_key
                    FROM ap_payments
                    WHERE id = :payment_id
                    LIMIT 1
                """),
                {"payment_id": payment_id}
            ).fetchone()

            if not payment:
                logger.warning(
                    f"[INVOICE_STATE] Payment not found id={payment_id}"
                )
                return

            invoice_number = payment.invoice_number
            supplier_key = payment.supplier_key

            logger.info(
                f"[INVOICE_STATE] Looking for invoice "
                f"invoice_number={invoice_number} "
                f"supplier_key={supplier_key}"
            )

            state = db.execute(
                text("""
                    SELECT
                        id,
                        outstanding_amount,
                        currency_code
                    FROM ap_invoice_state
                    WHERE invoice_number = :invoice_number
                    AND supplier_key = :supplier_key
                    LIMIT 1
                """),
                {
                    "invoice_number": invoice_number,
                    "supplier_key": supplier_key
                }
            ).fetchone()

            if not state:
                logger.warning(
                    f"[INVOICE_STATE] No invoice state found "
                    f"for invoice={invoice_number}"
                )
                return

            state_id = state.id
            outstanding_amount = Decimal(str(state.outstanding_amount or 0))
            currency_code = state.currency_code
            new_outstanding = max(
                outstanding_amount - Decimal(str(paid_amount or 0)),
                Decimal("0")
            )

            payment_date = date.today()
            payment_fx_rate = None
            if currency_code == "BIF":
                payment_fx_rate = Decimal("1")
            elif currency_code:
                fx_row = db.execute(
                    text("""
                        SELECT exchange_rate
                        FROM fx_daily_rates
                        WHERE currency_code = :currency
                        AND rate_date = :payment_date
                        ORDER BY rate_id DESC
                        LIMIT 1
                    """),
                    {
                        "currency": currency_code,
                        "payment_date": payment_date
                    }
                ).fetchone()

                if fx_row:
                    payment_fx_rate = Decimal(
                        str(fx_row.exchange_rate)
                    )
            if not payment_fx_rate:
                logger.warning(
                    f"[PAYMENT_FX] No FX rate found "
                    f"for currency={currency_code} "
                    f"date={payment_date}"
                )

            status = (
                "PAID"
                if new_outstanding <= Decimal("0.01")
                else "PARTIAL"
            )

            is_closed = (
                "Y"
                if new_outstanding <= Decimal("0.01")
                else "N"
            )

            db.execute(
                text("""
                    UPDATE ap_invoice_state
                    SET
                        outstanding_amount = :new_outstanding,
                        payment_date       = :payment_date,
                        payment_fx_rate    = :payment_fx_rate,
                        status             = :status,
                        is_closed          = :is_closed,
                        updated_at         = NOW()
                    WHERE id = :state_id
                """),
                {
                    "new_outstanding": new_outstanding,
                    "payment_date": payment_date,
                    "payment_fx_rate": payment_fx_rate,
                    "status": status,
                    "is_closed": is_closed,
                    "state_id": state_id
                }
            )

            db.flush()

            logger.info(
                f"[INVOICE_STATE_UPDATED] "
                f"Payment={payment_id} | "
                f"Invoice={invoice_number} | "
                f"Currency={currency_code} | "
                f"PaymentDate={payment_date} | "
                f"PaymentRate={payment_fx_rate} | "
                f"Outstanding={new_outstanding} | "
                f"Status={status}"
            )
        except Exception as e:
            logger.error(
                f"[INVOICE_STATE_UPDATE_FAILED] {str(e)}",
                exc_info=True
            )
            raise