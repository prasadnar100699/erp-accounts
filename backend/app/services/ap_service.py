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

        slip_data = {
            # Beneficiary / Supplier
            "beneficiary_name": supplier_name,
            "beneficiary_address": supplier_address,
            "beneficiary_code": supplier_code,
            "beneficiary_tax_no": supplier_tax,
            "beneficiary_nif": supplier_nif,
            "beneficiary_account_name": account_name,
            "beneficiary_account_number": account_number,
            # For IBB
            "account_number": ibb_account_number,
            "bank_name": ibb_bank_name,
            "swift_code": ibb_swift_code,
            "amount_in_words": amount_words,
            "payment_details": motif,
            "company_account": bank_account,
            "currency": ibb_currency,
            "amount_figures": ibb_amount_figures,
            # ========== DTB-SPECIFIC FIELDS ========== 
            "agence": bank_branch or company_data.get('company_address', 'N/A'),
            "date": current_date,
            "devise": ibb_currency,
            "montant_chiffres": ibb_amount_figures,
            "montant_lettres": amount_words,
            "donneur_nom": company_name,
            "donneur_adresse": company_data.get('company_address', 'N/A'),
            "donneur_tel": company_contact,
            "ben_nom": supplier_name,
            "ben_adresse": supplier_address,
            "ben_tel": supplier_data.get('supplier_phone', company_contact),
            "banque_ben": ibb_bank_name,
            "swift": ibb_swift_code,
            "compte_ben": ibb_account_number,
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
            "beneficiary_bank": ibb_bank_name,
            "swift_bic": ibb_swift_code,
            "country": supplier_data.get('country', 'Burundi'),
            "motif": motif,
            "currency": ibb_currency,
            "amount_figures": ibb_amount_figures,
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
    import datetime
    import decimal

    def make_serializable(obj):
        if isinstance(obj, dict):
            return {k: make_serializable(v) for k, v in obj.items()}
        if isinstance(obj, (list, tuple)):
            return [make_serializable(i) for i in obj]
        if isinstance(obj, decimal.Decimal):
            return float(obj)
        if isinstance(obj, (datetime.datetime, datetime.date)):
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
                insert_stmt = text("""
                    INSERT INTO ap_payments
                    (source_payment_waiting_id, invoice_number, invoice_date, against_type,
                     supplier_key, company_key, payment_terms, remark,
                     total_amount, amount_need_to_pay, partial_paid_amount, credit_amount,
                     bank_id, payment_status, created_by, created_at)
                    VALUES
                    (:source_payment_waiting_id, :invoice_number, :invoice_date, :against_type,
                     :supplier_key, :company_key, :payment_terms, :remark,
                     :total_amount, :amount_need_to_pay, :partial_paid_amount, :credit_amount,
                     :bank_id, :payment_status, :created_by, :created_at)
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
                    'bank_id': waiting.get('bank_key'),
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
            with db.begin():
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

            return {"success": True, "message": "Bank updated"}
        finally:
            db.close()

    @staticmethod
    def generate_bank_slip(payment_id: int, user_id: int):
        """Generate bank payment slip PDF and update payment status."""
        db = next(get_db())
        purchase_db = PurchaseSessionLocal()
        user_db = UserSessionLocal()
        try:
            with db.begin():
                payment = db.query(APPayment).filter(APPayment.id == payment_id).first()
                if not payment:
                    raise ValueError("Payment not found")

                if payment.payment_status != 'PAYMENT_CREATED':
                    raise ValueError(f"Slip generation only allowed in PAYMENT_CREATED status (current: {payment.payment_status})")

                if not payment.bank_id:
                    raise ValueError("No bank selected for payment")

                # Fetch company bank details
                bank_row = user_db.execute(
                    text("""
                        SELECT company_bank_details_key, bank_name, account_no, ifsc, swift_code, iban_code,
                               bank_br_name, account_holder_name
                        FROM company_bank_details 
                        WHERE company_key = :ck
                        LIMIT 1
                    """),
                    {'ck': payment.company_key}
                ).fetchone()

                if not bank_row:
                    # Fallback to bank_master
                    bank_row = user_db.execute(
                        text("""
                            SELECT bank_key AS company_bank_details_key, bank_name, account_no, ifsc, swift_code, iban_code,
                                   bank_br_name, bank_name AS account_holder_name
                            FROM bank_master
                            WHERE bank_key = :bk
                            LIMIT 1
                        """),
                        {'bk': payment.bank_id}
                    ).fetchone()

                bank = dict(bank_row._mapping) if bank_row else {
                    'company_bank_details_key': None,
                    'bank_name': 'UNKNOWN BANK',
                    'account_no': 'N/A',
                    'ifsc': 'N/A',
                    'swift_code': 'N/A',
                    'iban_code': 'N/A',
                    'bank_br_name': 'N/A',
                    'account_holder_name': 'N/A'
                }

                # Determine bank code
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

                # Supplier bank details (primary first)
                supplier_bank_row = purchase_db.execute(
                    text(f"""
                        SELECT account_holder_name, account_number, swift_code, iban_code, bank_currency
                        FROM {settings.INVENTORY_DB_NAME}.bank_details
                        WHERE module_key = :sk AND module_name = 'SUPPLIER'
                          AND is_primary = 1
                        LIMIT 1
                    """),
                    {'sk': payment.supplier_key}
                ).fetchone()

                if not supplier_bank_row:
                    supplier_bank_row = purchase_db.execute(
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

                # Company master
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

                # Build slip data
                slip_data = build_bank_slip_data(
                    payment=payment,
                    supplier_data=supplier,
                    bank_data=bank,
                    company_data=company,
                    supplier_bank_data=supplier_bank
                )

                # Generate PDF
                slip = BankSlipFactory.get_slip(bank_code.upper() if bank_code else 'BCB')
                pdf_bytes = slip.generate_pdf(slip_data)

                if not pdf_bytes or len(pdf_bytes) < 100:
                    raise ValueError("PDF generation failed or produced invalid output")

                # Save file
                slips_dir = '/var/www/slips'
                os.makedirs(slips_dir, mode=0o755, exist_ok=True)
                slip_path = f"{slips_dir}/slip_{payment.id}.pdf"

                with open(slip_path, 'wb') as f:
                    f.write(pdf_bytes)

                if not os.path.exists(slip_path) or os.path.getsize(slip_path) == 0:
                    raise ValueError("Failed to save slip file")

                # Update payment
                payment.slip_path = f"/slips/slip_{payment.id}.pdf"
                payment.payment_status = 'BANK_SLIP_GENERATED'

                log_audit(
                    db,
                    'ap_payment',
                    payment.id,
                    'slip_generated',
                    {'status': 'PAYMENT_CREATED'},
                    {'status': 'BANK_SLIP_GENERATED', 'slip_path': payment.slip_path},
                    user_id
                )

            return {'slip_path': payment.slip_path}
        except Exception as e:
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
        user_id: int
    ):
        """
        Final accountant confirmation of payment.
        - Updates status to PAYMENT_SUCCESS
        - Records reference, proof, remarks
        - Triggers GL posting via SUPPLIER_PAYMENT event
        """
        db = next(get_db())
        try:
            with db.begin():
                payment = db.query(APPayment).filter(APPayment.id == payment_id).first()
                if not payment:
                    raise ValueError(f"Payment {payment_id} not found")

                allowed_statuses = ['BANK_SLIP_GENERATED', 'IN_PROCESS']
                if payment.payment_status not in allowed_statuses:
                    raise ValueError(
                        f"Cannot complete payment in status '{payment.payment_status}'. "
                        f"Allowed: {', '.join(allowed_statuses)}"
                    )

                if not reference_no or not reference_no.strip():
                    raise ValueError("Bank reference number (UTR/SWIFT) is required")

                if not proof_file_path or not proof_file_path.strip():
                    raise ValueError("Payment proof file path is required")

                # Store old state for audit
                old_state = {
                    'status': payment.payment_status,
                    'reference_no': payment.reference_no,
                    'proof_file_path': payment.proof_file_path,
                    'confirmed_by': payment.confirmed_by,
                    'confirmed_at': None
                }

                # Update payment record
                payment.reference_no = reference_no.strip()
                payment.proof_file_path = proof_file_path.strip()
                payment.remarks = remarks.strip() if remarks else None
                payment.confirmed_by = user_id
                payment.confirmed_at = datetime.utcnow()
                payment.payment_status = 'PAYMENT_SUCCESS'
                payment.updated_at = datetime.utcnow()

                # Audit log
                log_audit(
                    db,
                    'ap_payment',
                    payment.id,
                    'payment_completed',
                    old_state,
                    {
                        'status': 'PAYMENT_SUCCESS',
                        'reference_no': payment.reference_no,
                        'proof_file_path': payment.proof_file_path,
                        'confirmed_by': user_id,
                        'confirmed_at': payment.confirmed_at.isoformat()
                    },
                    user_id
                )

                # Finalize AP ledger summary
                try:
                    ledger_service = APLedgerService(db)
                    ledger_service.update_supplier_account(
                        supplier_key=payment.supplier_key,
                        company_key=payment.company_key,
                        last_payment_date=date.today()
                    )
                    logger.info(f"[COMPLETE] Supplier account finalized for payment {payment.id}")
                except Exception as e:
                    logger.error(f"[COMPLETE] Supplier account update failed: {str(e)}", exc_info=True)

                # ── GL Posting: Trigger SUPPLIER_PAYMENT event ────────────────
                try:
                    # Ensure ledger exists
                    ensure_supplier_ledger(
                        db=db,
                        supplier_key=payment.supplier_key,
                        company_key=payment.company_key
                    )

                    context = {
                        "supplier_id": payment.supplier_key,
                        "supplier_key": payment.supplier_key,  # both keys for flexibility
                        "company_key": payment.company_key,
                        "amount": payment.amount_need_to_pay,
                        "payment_mode_name": "BANK_TRANSFER",  # TODO: map from bank_id later
                        "bank_id": payment.bank_id,
                        "reference_id": payment.id,
                        "reference_no": payment.receipt_no or f"PAY-{payment.id}",
                        "date": payment.confirmed_at.date() if payment.confirmed_at else date.today(),
                        "narration": f"Supplier Payment {payment.receipt_no or payment.id} - {payment.invoice_number}"
                    }

                    posting_service = EventPostingService(db)
                    journal_result = posting_service.create_and_post_event_journal(
                        event_code="SUPPLIER_PAYMENT",
                        context=context,
                        company_id=1,
                        currency="USD",  # TODO: make dynamic
                        exchange_rate=Decimal("1.0"),
                        performed_by_id=user_id,
                        performed_by_name="Accountant"
                    )

                    logger.info(
                        f"[GL] SUPPLIER_PAYMENT posted | payment={payment.id} | "
                        f"journal_id={journal_result.get('journal_id')}"
                    )

                except Exception as gl_err:
                    logger.error(
                        f"[GL FAIL] SUPPLIER_PAYMENT posting failed for payment {payment.id}: {str(gl_err)}",
                        exc_info=True
                    )
                    # Non-blocking: payment still completes

                return {
                    'success': True,
                    'payment_id': payment.id,
                    'status': payment.payment_status,
                    'confirmed_at': payment.confirmed_at.isoformat() if payment.confirmed_at else None,
                    'message': "Payment completed successfully"
                }
        except Exception as e:
            logger.error(f"[COMPLETE] Payment {payment_id} failed: {str(e)}", exc_info=True)
            raise
        finally:
            db.close()