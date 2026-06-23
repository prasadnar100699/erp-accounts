from fastapi import Path
# backend/app/api/v1/ap.py
"""
Accounts Payable (AP) API endpoints
Handles supplier listing, payable invoices, payment creation, bank slip generation,
SWIFT upload, proof upload, and audit logging for the AP module.
"""

import os
from typing import List, Dict, Any, Optional

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Query
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session
from sqlalchemy import text
import os
from app.core.config import settings

from app.core.security import get_current_user, require_role
from app.core.logging import logger
from app.core.config import settings
from app.db.session import get_db
from app.db.purchase_db_session import PurchaseSessionLocal
from app.db.user_db_session import UserSessionLocal

from app.models.integration.supplier import ExternalSupplier
from app.models.integration.currency import ExternalCurrency
from app.models.ap.ap_payment import APPayment
from app.models.audit.audit_log import AuditLog
from app.models.accounting.chart_of_accounts import ChartOfAccount
from app.models.integration.supplier_master import ExternalSupplierMaster

# --- Place this import section at the top of the file ---

from fastapi.responses import StreamingResponse
from app.services.supplier_statement_pdf import generate_supplier_statement_pdf
from fastapi import Depends, HTTPException
from sqlalchemy.orm import Session
from datetime import datetime, date
from decimal import Decimal
from app.db.purchase_db_session import get_purchase_db
from app.models.integration.supplier import ExternalSupplier
from app.models.payment_waiting_list import PaymentWaitingList
from fastapi import APIRouter
from app.schemas.ap.supplier import SupplierResponse
from app.schemas.ap.invoice import (
    CommercialInvoiceResponse,
    SupplierDetailResponse,
    SupplierWithInvoicesResponse
)
from app.schemas.ap.payment import (
    CompletePaymentRequest,
    PaymentSummaryResponse,
    CompletePaymentResponse
)

from app.services.ap_service import APService
import shutil
from uuid import uuid4
from fastapi import Query


router = APIRouter(prefix="/ap", tags=["accounts-payable"])



@router.get("/supplier-invoices/{supplier_key}", tags=["accounts-payable"])
def get_supplier_invoice_aging(
    supplier_key: int = Path(..., description="Supplier Key"),
    db: Session = Depends(get_purchase_db),
    date_str: str = None
):
    """
    Returns invoice-level AP aging for a supplier.
    """
    # Use correct schema for supplier_master
    inventory_db_name = os.getenv("INVENTORY_DB_NAME", getattr(settings, "INVENTORY_DB_NAME", None))
    supplier_row = db.execute(
        text(f"""
            SELECT supplier_name, supplier_currency
            FROM {inventory_db_name}.supplier_master
            WHERE supplier_key = :supplier_key AND is_delete = 0 AND active_status = 1
        """),
        {"supplier_key": supplier_key}
    ).fetchone()
    if not supplier_row:
        return {"invoices": [], "supplierInfo": None}

    supplier_name = supplier_row[0]
    supplier_currency = supplier_row[1]
    if date_str:
        try:
            today = datetime.strptime(date_str, "%Y-%m-%d").date()
        except Exception:
            today = date.today()
    else:
        today = date.today()

    invoices = db.execute(
        text(f"""
            SELECT invoice_number, invoice_date, total_amount, partial_paid_amount, credit_amount
            FROM {inventory_db_name}.payment_waiting_list
            WHERE supplier_key = :supplier_key
              AND deleted = 0
              AND status IN ('APPROVED')
        """),
        {"supplier_key": supplier_key}
    ).fetchall()

    invoice_records = []
    aging_buckets = {'0-30': 0, '31-60': 0, '61-90': 0, '91+': 0}
    overdue = 0
    total_ap = 0
    for inv in invoices:
        invoice_number = inv[0]
        invoice_date = inv[1]
        total = inv[2] or 0
        partial_paid = inv[3] or 0
        credit = inv[4] or 0
        outstanding = total - partial_paid - credit
        if not invoice_date or outstanding <= 0:
            continue
        days = (today - invoice_date.date()).days if hasattr(invoice_date, 'date') else (today - invoice_date).days
        if days <= 30:
            aging_bucket = '0-30'
            aging_buckets['0-30'] += outstanding
        elif days <= 60:
            aging_bucket = '31-60'
            aging_buckets['31-60'] += outstanding
        elif days <= 90:
            aging_bucket = '61-90'
            aging_buckets['61-90'] += outstanding
        else:
            aging_bucket = '91+'
            aging_buckets['91+'] += outstanding
        invoice_records.append({
            'invoice_number': invoice_number,
            'invoice_date': invoice_date.strftime('%Y-%m-%d') if hasattr(invoice_date, 'strftime') else str(invoice_date),
            'aging_bucket': aging_bucket,
            'outstanding': float(outstanding),
            'currency': supplier_currency,
        })
        total_ap += outstanding
    overdue = aging_buckets['31-60'] + aging_buckets['61-90'] + aging_buckets['91+']
    supplier_info = {
        'supplier_name': supplier_name,
        'invoice_count': len(invoice_records),
        'aging': {
            '0-30': float(aging_buckets['0-30']),
            '31-60': float(aging_buckets['31-60']),
            '61-90': float(aging_buckets['61-90']),
            '91+': float(aging_buckets['91+']),
            'overdue': float(overdue),
            'total': float(total_ap),
        }
    }
    return {"invoices": invoice_records, "supplierInfo": supplier_info}

# --- AP Aging endpoint ---

@router.get("/aging", tags=["accounts-payable"])
def get_ap_aging(
    db: Session = Depends(get_purchase_db),
    accounting_db: Session = Depends(get_db),
    date_str: str = Query(None, description="Date for aging calculation in YYYY-MM-DD format")
):
    """
    Returns AP aging buckets for all active suppliers, with accurate real data.
    """
    # Use correct schema for supplier_master
    inventory_db_name = os.getenv("INVENTORY_DB_NAME", getattr(settings, "INVENTORY_DB_NAME", None))
    suppliers = db.execute(
        text(f"""
            SELECT supplier_key, supplier_name, supplier_currency
            FROM {inventory_db_name}.supplier_master
            WHERE is_delete = 0 AND active_status = 1
        """),
    ).fetchall()
    result = []
    
    if date_str:
        try:
            today = datetime.strptime(date_str, "%Y-%m-%d").date()
        except Exception:
            today = date.today()
    else:
        today = date.today()
        
    for supplier in suppliers:
        supplier_key = supplier[0]
        supplier_name = supplier[1]
        supplier_currency = supplier[2]
        payments_query = f"""
                SELECT total_amount, partial_paid_amount, credit_amount, invoice_date
                FROM {inventory_db_name}.payment_waiting_list
                WHERE supplier_key = :supplier_key
                  AND deleted = 0
                  AND payment_status IN ('READY_FOR_PAYMENT', 'FETCHED', 'AWAITING_SWIFT')
        """
        params = {"supplier_key": supplier_key}
        payments = db.execute(text(payments_query), params).fetchall()
        # Exclude any that are fully paid
        aging = {
            '0-30': Decimal('0.00'),
            '31-60': Decimal('0.00'),
            '61-90': Decimal('0.00'),
            '91+': Decimal('0.00'),
        }
        for payment in payments:
            invoice_date = payment.invoice_date if payment.invoice_date else None
            if not invoice_date:
                continue
            # Convert datetime to date if necessary
            if isinstance(invoice_date, datetime):
                invoice_date = invoice_date.date()
            days = (today - invoice_date).days
            # Outstanding = total_amount - partial_paid_amount - credit_amount
            total = payment.total_amount or Decimal('0.00')
            partial_paid = payment.partial_paid_amount or Decimal('0.00')
            credit = payment.credit_amount or Decimal('0.00')
            outstanding = total - partial_paid - credit
            if outstanding <= 0:
                continue
            # Fix: If invoice is in the future, count in 0-30 bucket
            if days <= 30:
                aging['0-30'] += outstanding
            elif days <= 60:
                aging['31-60'] += outstanding
            elif days <= 90:
                aging['61-90'] += outstanding
            else:
                aging['91+'] += outstanding
        # Also check ap_payments table for payments in process or completed, exclude PAYMENT_SUCCESS
        payments_done_query = """
                SELECT total_amount, partial_paid_amount, credit_amount, invoice_date
                FROM ap_payments
                WHERE supplier_key = :supplier_key
                  AND payment_status = 'PAYMENT_SUCCESS'
        """
        params_done = {"supplier_key": supplier_key}
        payments_done = accounting_db.execute(text(payments_done_query), params_done).fetchall()
        for payment in payments_done:
            invoice_date = payment[3]
            if not invoice_date:
                continue
            # Convert datetime to date if necessary
            if isinstance(invoice_date, datetime):
                invoice_date = invoice_date.date()
            days = (today - invoice_date).days
            total = Decimal(str(payment[0])) if payment[0] is not None else Decimal('0.00')
            partial_paid = Decimal(str(payment[1])) if payment[1] is not None else Decimal('0.00')
            credit = Decimal(str(payment[2])) if payment[2] is not None else Decimal('0.00')
            outstanding = total - partial_paid - credit
            # Remove from aging buckets if present
            if days <= 30:
                aging['0-30'] -= outstanding
            elif days <= 60:
                aging['31-60'] -= outstanding
            elif days <= 90:
                aging['61-90'] -= outstanding
            else:
                aging['91+'] -= outstanding
        
        # Include all suppliers, even with 0 outstanding (shows all suppliers in aging report)
        result.append({
            'supplier_key': str(supplier_key),
            'supplier_name': supplier_name,
            'currency': supplier_currency,
            'aging': {
                '0-30': float(max(aging['0-30'], 0)),
                '31-60': float(max(aging['31-60'], 0)),
                '61-90': float(max(aging['61-90'], 0)),
                '91+': float(max(aging['91+'], 0)),
            }
        })
    return result


@router.get("/aging/{supplier_key}/invoices", tags=["accounts-payable"])
def get_supplier_aging_invoices(
    supplier_key: int = Path(..., description="Supplier Key"),
    db: Session = Depends(get_purchase_db),
    accounting_db: Session = Depends(get_db),
    date_str: str = Query(None, description="Date for aging calculation in YYYY-MM-DD format")
):
    """
    Returns detailed aging invoices for a specific supplier.
    Shows all invoices with their aging bucket classification.
    """
    inventory_db_name = os.getenv("INVENTORY_DB_NAME", getattr(settings, "INVENTORY_DB_NAME", None))
    
    # Get supplier info
    supplier_row = db.execute(
        text(f"""
            SELECT supplier_key, supplier_name, supplier_currency
            FROM {inventory_db_name}.supplier_master
            WHERE supplier_key = :supplier_key AND is_delete = 0 AND active_status = 1
        """),
        {"supplier_key": supplier_key}
    ).fetchone()
    
    if not supplier_row:
        raise HTTPException(status_code=404, detail="Supplier not found")
    
    supplier_name = supplier_row[1]
    supplier_currency = supplier_row[2]
    
    if date_str:
        try:
            today = datetime.strptime(date_str, "%Y-%m-%d").date()
        except Exception:
            today = date.today()
    else:
        today = date.today()
    
    # Get invoice-level details from payment_waiting_list
    payments_query = f"""
        SELECT invoice_number, invoice_date, total_amount, partial_paid_amount, credit_amount, payment_status
        FROM {inventory_db_name}.payment_waiting_list
        WHERE supplier_key = :supplier_key
          AND deleted = 0
          AND payment_status IN ('READY_FOR_PAYMENT', 'FETCHED', 'AWAITING_SWIFT')
        ORDER BY invoice_date ASC
    """
    
    payments = db.execute(text(payments_query), {"supplier_key": supplier_key}).fetchall()
    
    invoices = []
    aging_buckets = {
        '0-30': Decimal('0.00'),
        '31-60': Decimal('0.00'),
        '61-90': Decimal('0.00'),
        '91+': Decimal('0.00'),
    }
    
    for payment in payments:
        invoice_number = payment[0]
        invoice_date = payment[1]
        total = payment[2] or Decimal('0.00')
        partial_paid = payment[3] or Decimal('0.00')
        credit = payment[4] or Decimal('0.00')
        outstanding = total - partial_paid - credit
        
        if not invoice_date or outstanding <= 0:
            continue
        
        if isinstance(invoice_date, datetime):
            invoice_date = invoice_date.date()
        
        days = (today - invoice_date).days
        
        if days <= 30:
            aging_bucket = '0-30'
            aging_buckets['0-30'] += outstanding
        elif days <= 60:
            aging_bucket = '31-60'
            aging_buckets['31-60'] += outstanding
        elif days <= 90:
            aging_bucket = '61-90'
            aging_buckets['61-90'] += outstanding
        else:
            aging_bucket = '91+'
            aging_buckets['91+'] += outstanding
        
        invoices.append({
            'invoice_number': str(invoice_number),
            'invoice_date': invoice_date.strftime('%Y-%m-%d'),
            'days_old': days,
            'total_amount': float(total),
            'paid_amount': float(partial_paid),
            'outstanding_amount': float(outstanding),
            'aging_bucket': aging_bucket,
            'currency': supplier_currency,
        })
    
    total_outstanding = sum(aging_buckets.values())
    overdue = aging_buckets['31-60'] + aging_buckets['61-90'] + aging_buckets['91+']
    
    supplier_info = {
        'supplier_name': supplier_name,
        'supplier_key': str(supplier_key),
        'currency': supplier_currency,
        'invoice_count': len(invoices),
        'aging_summary': {
            '0-30': float(aging_buckets['0-30']),
            '31-60': float(aging_buckets['31-60']),
            '61-90': float(aging_buckets['61-90']),
            '91+': float(aging_buckets['91+']),
            'overdue': float(overdue),
            'total': float(total_outstanding),
        }
    }
    
    return {
        "supplier_info": supplier_info,
        "invoices": invoices,
        "report_date": today.strftime('%Y-%m-%d')
    }


# --- AP Ledger JSON endpoint for Supplier Ledger UI ---
from app.services.ap_ledger_service import APLedgerService

@router.get("/suppliers/{supplier_id}/ledger")
def get_supplier_ledger(
    supplier_id: int,
    company_key: str = None,
    from_date: str = None,
    to_date: str = None,
    db: Session = Depends(get_db)
):
    """
    Return AP ledger entries for a supplier as JSON (for UI display).
    """
    service = APLedgerService(db)
    from datetime import datetime
    from_date_parsed = datetime.strptime(from_date, "%Y-%m-%d").date() if from_date else None
    to_date_parsed = datetime.strptime(to_date, "%Y-%m-%d").date() if to_date else None
    ledger = service.get_supplier_ledger(
        supplier_key=supplier_id,
        company_key=company_key,
        from_date=from_date_parsed,
        to_date=to_date_parsed
    )
    return {"supplier_id": supplier_id, "ledger": ledger}

# Endpoint to update payment status (e.g., to 'in_process')
from fastapi import Body

@router.patch("/payments/{payment_id}/status")
def update_payment_status(
    payment_id: int,
    status: str = Body(..., embed=True),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user)
):
    """Update payment status (e.g., to 'in_process')"""
    payment = db.query(APPayment).filter(APPayment.id == payment_id).first()
    if not payment:
        raise HTTPException(status_code=404, detail="Payment not found")
    # Only allow certain transitions (e.g., from PAYMENT_CREATED or BANK_SLIP_GENERATED to IN_PROCESS)
    allowed_from = ['PAYMENT_CREATED', 'BANK_SLIP_GENERATED']
    if payment.payment_status not in allowed_from:
        raise HTTPException(status_code=400, detail="Status update not allowed from current state")
    if status.lower() != 'in_process':
        raise HTTPException(status_code=400, detail="Invalid status value")
    payment.payment_status = 'IN_PROCESS'
    db.commit()
    return {"success": True, "payment_id": payment_id, "new_status": payment.payment_status}



@router.get("/invoices/{invoice_number}/banks")
def get_banks_for_invoice(invoice_number: str):
    """
    Return the supplier's default bank (from invoice), even if not mapped, and mapped banks for Add Payment modal.
    """
    purchase_db = PurchaseSessionLocal()
    user_db = UserSessionLocal()
    from app.db.session import get_db, SessionLocal
    from app.models.bank_ledger_mapping import BankLedgerMapping
    db = SessionLocal()
    try:
        # Find the invoice and its bank_key
        invoice_row = purchase_db.execute(
            text(f"""
                SELECT bank_key FROM {settings.INVENTORY_DB_NAME}.payment_waiting_list
                WHERE invoice_number = :inv
            """),
            {"inv": invoice_number}
        ).fetchone()
        invoice_bank_key = invoice_row[0] if invoice_row else None

        # Fetch default bank info (even if not mapped)
        default_bank = None
        if invoice_bank_key:
            default_bank_row = user_db.execute(
                text(f"""
                    SELECT bank_key, bank_name FROM {settings.USER_DB_NAME}.bank_master
                    WHERE bank_key = :bank_key
                """),
                {"bank_key": invoice_bank_key}
            ).fetchone()
            if default_bank_row:
                default_bank = {
                    "bank_id": default_bank_row[0],
                    "bank_name": default_bank_row[1]
                }

        # Get all mapped bank_ids from bank_ledger_mapping
        mapped_bank_ids = set(
            row[0] for row in db.query(BankLedgerMapping.bank_id).distinct().all()
        )

        # Fetch all active banks from bank_master that are mapped
        mapped_banks = []
        if mapped_bank_ids:
            placeholders = ",".join([str(bid) for bid in mapped_bank_ids])
            banks_result = user_db.execute(
                text(f"""
                    SELECT bank_key, bank_name FROM {settings.USER_DB_NAME}.bank_master
                    WHERE active_status = 1 AND delete_flag = 0 AND bank_key IN ({placeholders})
                """),
            )
            for row in banks_result.fetchall():
                mapped_banks.append({
                    "bank_id": row[0],
                    "bank_name": row[1]
                })

        # Optionally fetch company_bank_details for the assigned bank
        company_bank_details = None
        if invoice_bank_key:
            cbd_result = user_db.execute(
                text(f"""
                    SELECT cbd.company_bank_details_key, cbd.bank_key, bm.bank_name, cbd.bank_br_name, cbd.account_no, cbd.address, cbd.ifsc, cbd.swift_code, cbd.ad_code, cbd.bsr_code, cbd.company_key, cbd.user_key, cbd.iban_code, cbd.account_holder_name, cbd.currency_key
                    FROM {settings.USER_DB_NAME}.company_bank_details cbd
                    LEFT JOIN {settings.USER_DB_NAME}.bank_master bm ON bm.bank_key = cbd.bank_key
                    WHERE cbd.bank_key = :bank_key AND bm.active_status = 1 AND bm.delete_flag = 0
                """),
                {"bank_key": invoice_bank_key}
            )
            row = cbd_result.fetchone()
            if row:
                keys = [
                    "company_bank_details_key", "bank_key", "bank_name", "bank_br_name", "account_no", "address", "ifsc", "swift_code", "ad_code", "bsr_code", "company_key", "user_key", "iban_code", "account_holder_name", "currency_key"
                ]
                company_bank_details = dict(zip(keys, row))

        return {
            "default_bank": default_bank,
            "mapped_banks": mapped_banks,
            "company_bank_details": company_bank_details
        }
    finally:
        purchase_db.close()
        user_db.close()
        db.close()

# --- Place this endpoint after router is defined ---
@router.get("/suppliers/{supplier_id}/statement", response_class=StreamingResponse)
def get_supplier_statement_pdf(supplier_id: int, db: Session = Depends(get_db)):
    """
    Generate and return a professional supplier statement PDF for the given supplier.
    """
    purchase_db = PurchaseSessionLocal()
    user_db = UserSessionLocal()
    try:
        # --- Company Info (replace with your actual company info or fetch from config/db) ---
        company = {
            'name': 'Your Company Name',
            'address': 'Company Address, City, Country',
        }
        logo_path = None  # Set path to logo if available

        # --- Supplier Info ---
        currency_map = {}
        currencies = user_db.query(ExternalCurrency).filter(
            ExternalCurrency.active_status == 1,
            ExternalCurrency.delete_flag == False
        ).all()
        for curr in currencies:
            currency_map[str(curr.currency_key)] = curr.currency_code

        supplier = purchase_db.query(ExternalSupplier).filter(
            ExternalSupplier.supplier_key == supplier_id,
            ExternalSupplier.is_delete == 0,
            ExternalSupplier.active_status == 1
        ).first()
        if not supplier:
            raise HTTPException(status_code=404, detail="Supplier not found")
        currency_display = currency_map.get(str(supplier.supplier_currency), "N/A")
        supplier_info = {
            'name': supplier.supplier_name,
            'address': supplier.supplier_address or '',
            # No supplier_contact field, so use supplier_code or blank as placeholder
            'contact': supplier.supplier_code or '',
            'currency': currency_display,
        }

        # --- Statement Period (for now, use all time or set as needed) ---
        period = f"Up to {datetime.now().strftime('%Y-%m-%d')}"

        # --- Invoices ---
        result = purchase_db.execute(
            text(f"""
                SELECT * FROM {settings.INVENTORY_DB_NAME}.payment_waiting_list
                WHERE supplier_key = :sid
            """),
            {"sid": supplier_id}
        )
        rows = result.fetchall()
        columns = result.keys()
        invoices = []
        total_invoiced = 0
        total_paid = 0
        outstanding = 0
        in_process = 0
        remaining_balance = 0
        aging_buckets = {'0-30': 0, '31-60': 0, '61-90': 0, '90+': 0}
        for row in rows:
            row_dict = dict(zip(columns, row))
            amount = float(row_dict.get('amount_need_to_pay') or 0)
            paid = float(row_dict.get('partial_paid_amount') or 0)
            status = row_dict.get('payment_status', 'READY_FOR_PAYMENT')
            due_date = row_dict.get('due_date')
            invoice_date = row_dict.get('invoice_date')
            balance = amount - paid
            # Aging calculation (simple example, adjust as needed)
            if invoice_date:
                days = (datetime.now().date() - invoice_date).days if hasattr(invoice_date, 'days') else 0
                if days <= 30:
                    aging_buckets['0-30'] += balance
                elif days <= 60:
                    aging_buckets['31-60'] += balance
                elif days <= 90:
                    aging_buckets['61-90'] += balance
                else:
                    aging_buckets['90+'] += balance
            invoices.append({
                'invoice_number': row_dict.get('invoice_number', ''),
                'invoice_date': str(invoice_date) if invoice_date else '',
                'due_date': str(due_date) if due_date else '',
                'amount': f"{amount:,.2f}",
                'paid': f"{paid:,.2f}",
                'status': status,
                'balance': f"{balance:,.2f}",
            })
            total_invoiced += amount
            total_paid += paid
            outstanding += balance if status == 'READY_FOR_PAYMENT' else 0
            in_process += balance if status == 'IN_PROCESS' else 0
            remaining_balance += balance

        summary = {
            'total_invoiced': f"{total_invoiced:,.2f}",
            'total_paid': f"{total_paid:,.2f}",
            'outstanding': f"{outstanding:,.2f}",
            'in_process': f"{in_process:,.2f}",
            'remaining_balance': f"{remaining_balance:,.2f}",
        }
        aging = {k: f"{v:,.2f}" for k, v in aging_buckets.items()}

        pdf_buffer = generate_supplier_statement_pdf(
            company=company,
            supplier=supplier_info,
            summary=summary,
            invoices=invoices,
            aging=aging,
            period=period,
            logo_path=logo_path
        )
        return StreamingResponse(pdf_buffer, media_type="application/pdf", headers={
            "Content-Disposition": f"attachment; filename=SupplierStatement_{supplier_id}.pdf"
        })
    finally:
        purchase_db.close()
        user_db.close()

# ──────────────────────────────────────────────────────────────────────────────
#                               UPLOAD DIRECTORIES
# ──────────────────────────────────────────────────────────────────────────────

# Ensure directories exist (done once at module level)
os.makedirs(os.path.join(settings.UPLOAD_BASE_DIR, settings.PROOF_SUBDIR), exist_ok=True)
os.makedirs(os.path.join(settings.UPLOAD_BASE_DIR, settings.SWIFT_SUBDIR), exist_ok=True)


# ─────────────────────────────────────────────────────────────────────────────
# API Endpoints
# ────────────────────────────────────────────────────────────────────────────
@router.get("/health")
async def health_check():
    """Simple health check endpoint"""
    return {"status": "ok"}


def map_currency_keys_to_codes(currency_keys_str: str, currency_map: Dict[str, str]) -> str:
    if not currency_keys_str:
        return ""
    keys = [k.strip() for k in str(currency_keys_str).split(",")]
    codes = [currency_map.get(k, "") for k in keys if k in currency_map]
    return ",".join(filter(None, codes))


@router.get("/suppliers", response_model=List[SupplierResponse])
def get_suppliers(
    fiscal_period_id: Optional[int] = Query(None),
    db: Session = Depends(get_db)
):
    purchase_db = PurchaseSessionLocal()
    user_db = UserSessionLocal()

    try:
        # =========================
        # Currency Mapping
        # =========================
        currency_map = {}
        currencies = user_db.query(ExternalCurrency).filter(
            ExternalCurrency.active_status == 1,
            ExternalCurrency.delete_flag == False
        ).all()

        for curr in currencies:
            currency_map[str(curr.currency_key)] = curr.currency_code

        # =========================
        # Fiscal Period
        # =========================
        fiscal_start = None
        fiscal_end = None

        if fiscal_period_id:
            from app.services.fiscal_period_helper import get_fiscal_period_by_id
            period = get_fiscal_period_by_id(db, fiscal_period_id)
            if period:
                fiscal_start = period.start_date
                fiscal_end = period.end_date

        # =========================
        # Fetch Supplier Summary FIRST (Only suppliers with open bills)
        # =========================
        summary_query = f"""
            SELECT
                supplier_key,
                COUNT(*) AS open_bills,
                COALESCE(SUM(amount_need_to_pay), 0) AS outstanding
            FROM {settings.INVENTORY_DB_NAME}.payment_waiting_list
            WHERE
                supplier_key IS NOT NULL
                AND (deleted = b'0' OR deleted IS NULL)
                AND status = 'APPROVED'
                AND (deleted = b'0' OR deleted IS NULL)
        """

        summary_params = {}

        if fiscal_start and fiscal_end:
            summary_query += """
                AND invoice_date >= :fiscal_start
                AND invoice_date <= :fiscal_end
            """
            summary_params["fiscal_start"] = fiscal_start
            summary_params["fiscal_end"] = fiscal_end

        summary_query += """
            GROUP BY supplier_key
            HAVING SUM(amount_need_to_pay) > 0 OR COUNT(*) > 0
        """

        summary_result = purchase_db.execute(
            text(summary_query), summary_params
        ).fetchall()

        # =========================
        # Convert Summary to Dict + Collect Supplier Keys
        # =========================
        supplier_summary_map = {}
        active_supplier_keys = set()

        for row in summary_result:
            if row[0] is None:
                continue
            supplier_key = int(row[0])
            active_supplier_keys.add(supplier_key)

            supplier_summary_map[supplier_key] = {
                "open_bills": int(row[1] or 0),
                "outstanding": float(row[2] or 0)
            }

        if not active_supplier_keys:
            return []  # No suppliers with open invoices

        # =========================
        # Fetch Only Relevant Suppliers
        # =========================
        suppliers = purchase_db.query(ExternalSupplier).filter(
            ExternalSupplier.is_delete == 0,
            ExternalSupplier.active_status == 1,
            ExternalSupplier.supplier_key.in_(active_supplier_keys)
        ).all()

        # =========================
        # Build Response
        # =========================
        result = []

        for supplier in suppliers:
            supplier_key = int(supplier.supplier_key)

            summary = supplier_summary_map.get(supplier_key, {})

            currency_display = map_currency_keys_to_codes(
                supplier.supplier_currency, currency_map
            )

            raw_category = getattr(supplier, "supplier_category", None) or "Domestic"
            display_category = "International" if str(raw_category).lower() in ["international", "foreign", "import"] else "Domestic"

            result.append(
                SupplierResponse(
                    id=str(supplier_key),
                    name=supplier.supplier_name,
                    contact=supplier.supplier_address or "N/A",
                    currency=currency_display,
                    outstanding=float(summary.get("outstanding", 0.0)),
                    open_bills=int(summary.get("open_bills", 0)),
                    last_activity=(
                        supplier.updated_dt.isoformat()
                        if getattr(supplier, 'updated_dt', None)
                        else None
                    ),
                    supplier_category=display_category,
                )
            )

        return result

    finally:
        purchase_db.close()
        user_db.close()


@router.get("/suppliers/{supplier_id}", response_model=SupplierWithInvoicesResponse)
def get_supplier_detail(
    supplier_id: int, 
    db: Session = Depends(get_db),
    fiscal_period_id: Optional[int] = Query(None, description="Fiscal period ID for filtering")
):
    """
    Get detailed supplier information and associated payable invoices.
    """
    purchase_db = PurchaseSessionLocal()
    user_db = UserSessionLocal()

    try:
        # =========================
        # Currency Mapping
        # =========================
        currency_map: Dict[str, str] = {}
        currencies = user_db.query(ExternalCurrency).filter(
            ExternalCurrency.active_status == 1,
            ExternalCurrency.delete_flag == False
        ).all()

        for curr in currencies:
            currency_map[str(curr.currency_key)] = curr.currency_code

        # =========================
        # Fiscal Period
        # =========================
        fiscal_start = None
        fiscal_end = None
        if fiscal_period_id:
            from app.services.fiscal_period_helper import get_fiscal_period_by_id
            period = get_fiscal_period_by_id(db, fiscal_period_id)
            if period:
                fiscal_start = period.start_date
                fiscal_end = period.end_date

        # =========================
        # Fetch Supplier
        # =========================
        supplier = purchase_db.query(ExternalSupplier).filter(
            ExternalSupplier.supplier_key == supplier_id,
            ExternalSupplier.is_delete == 0,
            ExternalSupplier.active_status == 1
        ).first()

        if not supplier:
            raise HTTPException(status_code=404, detail="Supplier not found")

        currency_display = map_currency_keys_to_codes(supplier.supplier_currency, currency_map)

        raw_category = getattr(supplier, 'supplier_category', None) or getattr(supplier, 'category', None) or "Domestic"
        display_category = "INTERNATIONAL" if str(raw_category).upper() in ["INTERNATIONAL", "FOREIGN", "IMPORT"] else "DOMESTIC"

        supplier_detail = SupplierDetailResponse(
            id=str(supplier.supplier_key),
            name=supplier.supplier_name,
            contact=supplier.supplier_address or "N/A",
            currency=currency_display,
            supplier_code=supplier.supplier_code or "",
            address=supplier.supplier_address,
            tax_number=supplier.tax_number,
            credit_days=supplier.credit_days or 0,
            credit_limit=float(supplier.credit_limit or 0),
            category=display_category,
            supplier_category=display_category,
        )

        # =========================
        # Fetch Invoices - MATCHING THE SUMMARY QUERY
        # =========================
        invoice_query = f"""
            SELECT pwl.*, bm.bank_name, bm.bank_key as bm_bank_key
            FROM {settings.INVENTORY_DB_NAME}.payment_waiting_list pwl
            LEFT JOIN {settings.USER_DB_NAME}.bank_master bm 
                ON bm.bank_key = pwl.bank_key
                AND bm.active_status = 1
                AND bm.delete_flag = 0
            WHERE pwl.supplier_key = :sid
              AND pwl.supplier_key IS NOT NULL
              AND (pwl.deleted = b'0' OR pwl.deleted IS NULL)
              AND pwl.status = 'APPROVED'
              AND (pwl.deleted = b'0' OR pwl.deleted IS NULL)
        """

        query_params = {"sid": supplier_id}

        if fiscal_start and fiscal_end:
            invoice_query += """
                AND pwl.invoice_date >= :fiscal_start 
                AND pwl.invoice_date <= :fiscal_end
            """
            query_params.update({
                "fiscal_start": fiscal_start,
                "fiscal_end": fiscal_end
            })

        result = purchase_db.execute(text(invoice_query), query_params)
        rows = result.fetchall()
        columns = result.keys()

        invoices = []

        for row in rows:
            row_dict = dict(zip(columns, row))

            bank_key = (
                row_dict.get("bm_bank_key")
                or row_dict.get("bank_key")
            )

            # Ledger Mapping
            mapping = (
                db.query(BankLedgerMapping)
                .filter(
                    BankLedgerMapping.bank_id == bank_key
                )
                .order_by(
                    BankLedgerMapping.is_default.desc()
                )
                .first()
            )

            ledger_name = None
            ledger_code = None
            ledger_account_id = None

            if mapping:
                ledger_account_id = mapping.ledger_account_id

                if mapping.ledger_account:
                    ledger_name = mapping.ledger_account.name
                    ledger_code = mapping.ledger_account.code

            # Slip Template Mapping
            slip_template = (
                db.query(BankSlipTemplate)
                .filter(
                    BankSlipTemplate.bank_id == bank_key
                )
                .first()
            )

            # ==================================
            # AP Payment Readiness Validation
            # ==================================
            configuration_errors = []

            if not bank_key:
                configuration_errors.append(
                    "Bank not assigned to invoice"
                )

            if not mapping:
                configuration_errors.append(
                    "Ledger Mapping Missing"
                )

            if not slip_template:
                configuration_errors.append(
                    "Bank Slip Template Missing"
                )

            ap_ready = (
                len(configuration_errors) == 0
            )

            invoices.append({
                "id": str(row_dict.get("payment_waiting_id")),
                "invoice_number": row_dict.get("invoice_number"),
                "invoice_date": row_dict.get("invoice_date"),
                "supplier_key": str(row_dict.get("supplier_key")),
                "status": str(row_dict.get("status") or ""),
                "total_amount": float(row_dict.get("amount_need_to_pay") or 0),
                "tax_amount": float(row_dict.get("credit_amount") or 0),
                "other_charges": float(row_dict.get("partial_paid_amount") or 0),
                "round_off": 0.0,
                "pending_by": row_dict.get("remark") or "N/A",
                "linked_document": False,
                "shipment_status": None,
                "payment_approval_status": None,
                "rejection_timestamp": None,
                "rejection_reason": None,
                "payment_status": row_dict.get("payment_status") or "READY_FOR_PAYMENT",

                # Existing
                "bank_name": row_dict.get("bank_name") or "N/A",
                "bank_key": bank_key,

                # New
                "ledger_account_id": ledger_account_id,
                "ledger_name": ledger_name,
                "ledger_code": ledger_code,

                "bank_mapping_exists": mapping is not None,
                "slip_template_exists": slip_template is not None,

                "ap_ready": ap_ready,
                "configuration_errors": configuration_errors,
            })

        return SupplierWithInvoicesResponse(
            supplier=supplier_detail,
            invoices=invoices
        )

    finally:
        purchase_db.close()
        user_db.close()


@router.patch("/payables/invoices/{waiting_id}/bank")
def update_invoice_bank(
    waiting_id: int,
    bank_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user)
):
    """Change bank account for an invoice before payment is created."""
    try:
        APService.update_invoice_bank(waiting_id, bank_id, current_user.id)
        return {"success": True, "message": "Bank updated successfully"}
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to update bank: {str(e)}")

# Enhanced endpoint to create supplier payment voucher with support for different payment modes and international/domestic flows
# This endpoint will handle both international and domestic payment voucher creation, with dynamic field handling based on payment mode and category.
from app.models.bank_ledger_mapping import BankLedgerMapping
from app.models.bank_slip_template import BankSlipTemplate
from app.db.purchase_db_session import PurchaseSessionLocal


@router.post("/supplier-payments/create-voucher")
def create_supplier_payment_voucher(
    payload: dict = Body(...),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user)
):
    """
    Create supplier payment voucher for both International and Domestic suppliers.

    Rules:
    1. Bank always comes from payment_waiting_list.bank_key
    2. Ledger always comes from bank_ledger_mapping
    3. Bank Slip Template must exist
    4. User cannot override bank or ledger from frontend
    """

    try:
        logger.info(f"[CREATE-VOUCHER] Received payload: {payload}")

        supplier_key = payload.get("supplier_key") or payload.get("supplier_id")
        invoice_number = payload.get("invoice_number")
        payment_mode = payload.get("payment_mode") or payload.get("mode")
        amount = payload.get("amount")
        narration = payload.get("narration", "")
        is_international = payload.get("is_international", False)

        waiting_id = (
            payload.get("waiting_id")
            or payload.get("payment_waiting_id")
            or payload.get("id")
        )

        if not supplier_key or not invoice_number:
            raise HTTPException(
                status_code=400,
                detail="supplier_key and invoice_number are required"
            )

        if not waiting_id:
            raise HTTPException(
                status_code=400,
                detail="waiting_id is required"
            )

        purchase_db = PurchaseSessionLocal()

        try:
            # =====================================================
            # STEP 1 : FETCH BANK FROM PAYMENT WAITING LIST
            # =====================================================
            invoice_row = purchase_db.execute(
                text(f"""
                    SELECT
                        payment_waiting_id,
                        bank_key
                    FROM {settings.INVENTORY_DB_NAME}.payment_waiting_list
                    WHERE payment_waiting_id = :waiting_id
                      AND (deleted = b'0' OR deleted IS NULL)
                """),
                {"waiting_id": waiting_id}
            ).fetchone()

            if not invoice_row:
                raise HTTPException(
                    status_code=404,
                    detail="Invoice not found"
                )

            invoice_bank_id = invoice_row.bank_key

            if not invoice_bank_id:
                raise HTTPException(
                    status_code=400,
                    detail="No bank assigned to invoice. Please assign a bank first."
                )

        finally:
            purchase_db.close()

        # =====================================================
        # STEP 2 : VALIDATE LEDGER MAPPING
        # =====================================================
        ledger_mapping = (
            db.query(BankLedgerMapping)
            .filter(
                BankLedgerMapping.bank_id == invoice_bank_id
            )
            .order_by(
                BankLedgerMapping.is_default.desc()
            )
            .first()
        )

        if not ledger_mapping:
            raise HTTPException(
                status_code=400,
                detail=(
                    "Selected bank is not mapped with a Ledger Account. "
                    "Please configure Bank Ledger Mapping first."
                )
            )

        # Force ledger from mapping
        account_id = ledger_mapping.ledger_account_id

        # =====================================================
        # STEP 3 : VALIDATE SLIP TEMPLATE
        # =====================================================
        template = (
            db.query(BankSlipTemplate)
            .filter(
                BankSlipTemplate.bank_id == invoice_bank_id
            )
            .first()
        )

        if not template:
            raise HTTPException(
                status_code=400,
                detail=(
                    "Selected bank is not mapped with a Bank Slip Template. "
                    "Please configure Bank Slip Template first."
                )
            )

        # =====================================================
        # STEP 4 : FETCH BANK NAME
        # =====================================================
        user_db = UserSessionLocal()

        try:
            bank_row = user_db.execute(
                text(f"""
                    SELECT bank_name
                    FROM {settings.USER_DB_NAME}.bank_master
                    WHERE bank_key = :bank_key
                """),
                {"bank_key": invoice_bank_id}
            ).fetchone()

            bank_name = bank_row[0] if bank_row else None

        finally:
            user_db.close()

        bank_id = invoice_bank_id

        logger.info(
            f"[VOUCHER] Invoice Bank={bank_id}, "
            f"Ledger={account_id}, "
            f"Template={template.template_uid}"
        )

        # =====================================================
        # INTERNATIONAL PAYMENT
        # =====================================================
        if is_international:

            payment_obj = APService.create_international_payment(
                waiting_id=waiting_id,
                user_id=current_user.id,
                bank_id=bank_id,
                bank_name=bank_name,
                ledger_account_id=account_id
            )

            return {
                "success": True,
                "voucher_number": (
                    f"PV-{datetime.now().year}-"
                    f"{getattr(payment_obj, 'id', 0):06d}"
                ),
                "payment_id": getattr(payment_obj, "id", None),
                "status": getattr(
                    payment_obj,
                    "payment_status",
                    "PAYMENT_CREATED"
                ),
            }

        # =====================================================
        # DOMESTIC PAYMENT
        # =====================================================
        else:

            invoice_date = payload.get("invoice_date")

            if not invoice_date:
                purchase_db = PurchaseSessionLocal()

                try:
                    result = purchase_db.execute(
                        text(f"""
                            SELECT invoice_date
                            FROM {settings.INVENTORY_DB_NAME}.payment_waiting_list
                            WHERE payment_waiting_id = :id
                        """),
                        {"id": waiting_id}
                    ).fetchone()

                    if result and result[0]:
                        invoice_date = result[0]

                finally:
                    purchase_db.close()

            result = APService.create_domestic_payment(
                db=db,
                waiting_id=waiting_id,
                supplier_key=supplier_key,
                invoice_number=invoice_number,
                account_id=account_id,  # forced from mapping
                payment_mode=payment_mode,
                amount=Decimal(str(amount or 0)),
                narration=narration,
                user_id=current_user.id,
                company_key=payload.get("company_key", 1),
                invoice_date=invoice_date,
                bank_id=bank_id,
                bank_name=bank_name,
                cheque_number=payload.get("cheque_number"),
                cheque_date=payload.get("cheque_date"),
                dd_number=payload.get("dd_number"),
                dd_issue_date=payload.get("dd_issue_date"),
                upi_id=payload.get("upi_id"),
                upi_transaction_id=payload.get("upi_transaction_id"),
                bank_reference=payload.get("bank_reference"),
            )

            return {
                "success": True,
                "voucher_number": result.get("voucher_number"),
                "payment_id": result.get("payment_id"),
                "status": result.get("status"),
            }

    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))

    except Exception as e:
        logger.exception("Failed to create supplier payment voucher")
        raise HTTPException(
            status_code=500,
            detail=f"Failed to create voucher: {str(e)}"
        )

@router.patch("/payments/{payment_id}/bank")
def change_payment_bank(
    payment_id: int,
    bank_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user)
):
    """Change bank for a payment (only allowed before bank slip generation)."""
    try:
        APService.change_payment_bank(payment_id, bank_id, current_user.id)
        return {"success": True, "message": "Payment bank updated"}
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to change bank: {str(e)}")


@router.post("/payments/{payment_id}/generate-slip")
def generate_bank_slip(
    payment_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user)
):
    """Generate bank payment slip PDF and update payment status."""
    try:
        logger.info(f"Generating slip for payment {payment_id} requested by user {current_user.id}")

        # === DIAGNOSTIC LOGGING ===
        logger.info(f"APService methods available: {[m for m in dir(APService) if not m.startswith('_')]}")
        logger.info(f"Has generate_bank_slip? {hasattr(APService, 'generate_bank_slip')}")
        logger.info(f"Has create_international_payment? {hasattr(APService, 'create_international_payment')}")

        result = APService.generate_bank_slip(payment_id, current_user.id)
        
        logger.info(f"Slip generated successfully for payment {payment_id}: {result['slip_path']}")
        
        return {
            "success": True,
            "slip_path": result["slip_path"],
            "payment_id": payment_id,
            "message": "Bank slip generated successfully"
        }
    except Exception as e:
        logger.error(f"Error generating slip for payment {payment_id}: {str(e)}", exc_info=True)
        raise HTTPException(
            status_code=500, 
            detail=f"Failed to generate slip: {str(e)}. Check that the payment details and bank are properly configured."
        )

@router.get("/payments/{payment_id}/slip")
def download_bank_slip(
    payment_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user)
):
    """Download previously generated bank slip PDF."""
    payment = db.query(APPayment).filter(APPayment.id == payment_id).first()
    if not payment:
        logger.warning(f"Payment not found for ID {payment_id}")
        raise HTTPException(status_code=404, detail=f"Payment with ID {payment_id} not found")
    if not payment.slip_path:
        logger.warning(f"No slip_path for payment {payment_id}. Status: {payment.payment_status}")
        raise HTTPException(
            status_code=404,
            detail="Bank slip has not been generated yet. Please generate the slip first."
        )
    full_path = f"/var/www{payment.slip_path}"
    logger.debug(f"Attempting to serve slip from: {full_path}")
    if not os.path.exists(full_path):
        logger.error(f"Slip file missing: {full_path} for payment {payment_id}. Status: {payment.payment_status}")
        raise HTTPException(
            status_code=404,
            detail=f"Slip file not found on server. Payment status: {payment.payment_status}. Please regenerate the slip."
        )

    # --- NEW LOGIC: Set slip_viewed_at and update status on first view/download ---
    import datetime
    if payment.slip_viewed_at is None:
        payment.slip_viewed_at = datetime.datetime.utcnow()
        # Only update status if not already in process or done
        if payment.payment_status == 'BANK_SLIP_GENERATED':
            payment.payment_status = 'IN_PROCESS'
        db.commit()

    # Log file info for debugging
    file_size = os.path.getsize(full_path) if os.path.exists(full_path) else 0
    logger.info(f"Serving slip file for payment {payment_id}: {full_path} (size: {file_size} bytes)")
    
    try:
        return FileResponse(
            path=full_path,
            media_type="application/pdf",
            filename=f"bank_slip_{payment_id}.pdf"
        )
    except Exception as e:
        logger.error(f"Error serving slip file for payment {payment_id}: {str(e)}")
        raise HTTPException(
            status_code=500, 
            detail=f"Error serving slip file: {str(e)}"
        )


@router.get("/payments/{payment_id}/slip/status")
def check_slip_status(
    payment_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user)
):
    """Check if a slip has been generated for a payment and file exists."""
    payment = db.query(APPayment).filter(APPayment.id == payment_id).first()
    
    if not payment:
        raise HTTPException(status_code=404, detail=f"Payment with ID {payment_id} not found")
    
    slip_path_exists = False
    file_exists = False
    
    if payment.slip_path:
        slip_path_exists = True
        full_path = f"/var/www{payment.slip_path}"
        file_exists = os.path.exists(full_path)
    
    return {
        "payment_id": payment_id,
        "payment_status": payment.payment_status,
        "slip_path_recorded": payment.slip_path,
        "slip_path_exists": slip_path_exists,
        "file_exists": file_exists,
        "file_missing": slip_path_exists and not file_exists,
        "can_regenerate": payment.payment_status in ['PAYMENT_CREATED', 'BANK_SLIP_GENERATED', 'PAYMENT_SUCCESS']
    }


@router.post("/payments/{payment_id}/slip/regenerate")
def regenerate_slip_if_missing(
    payment_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user)
):
    """Regenerate a slip if the file is missing but payment exists."""
    try:
        payment = db.query(APPayment).filter(APPayment.id == payment_id).first()
        
        if not payment:
            raise ValueError(f"Payment not found")
        
        # Allow regeneration for payments in these states
        if payment.payment_status not in ['PAYMENT_CREATED', 'BANK_SLIP_GENERATED', 'PAYMENT_SUCCESS']:
            raise ValueError(f"Cannot regenerate slip for payment with status: {payment.payment_status}")
        
        logger.info(f"Regenerating slip for payment {payment_id} (current status: {payment.payment_status})")
        
        # Change status back to PAYMENT_CREATED temporarily to allow generation
        original_status = payment.payment_status
        payment.payment_status = 'PAYMENT_CREATED'
        db.commit()
        
        # Generate slip
        try:
            result = APService.generate_bank_slip(payment_id, current_user.id)
            db.refresh(payment)
            
            return {
                "success": True,
                "message": f"Slip regenerated successfully",
                "slip_path": result["slip_path"],
                "original_status": original_status,
                "new_status": payment.payment_status
            }
        except Exception as gen_err:
            # Restore original status if generation fails
            payment.payment_status = original_status
            db.commit()
            raise gen_err
            
    except ValueError as ve:
        error_msg = str(ve)
        logger.warning(f"Validation error regenerating slip for payment {payment_id}: {error_msg}")
        raise HTTPException(status_code=400, detail=error_msg)
    except Exception as e:
        error_msg = str(e)
        logger.error(f"Error regenerating slip for payment {payment_id}: {error_msg}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Failed to regenerate slip: {error_msg}")


# ──────────────────────────────────────────────────────────────────────────────
#                             SWIFT COPY UPLOAD (updated)
# ──────────────────────────────────────────────────────────────────────────────

@router.post("/payments/{payment_id}/upload-swift")
async def upload_swift_copy(
    payment_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user)
):
    """Upload SWIFT copy / payment confirmation document."""
    if not file.content_type.startswith("application/pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are allowed")

    contents = await file.read()

    filename_safe = file.filename.replace("/", "_").replace("\\", "_")
    safe_filename = f"swift_{payment_id}_{filename_safe}"

    swift_dir = os.path.join(settings.UPLOAD_BASE_DIR, settings.SWIFT_SUBDIR)
    swift_path = os.path.join(swift_dir, safe_filename)

    try:
        with open(swift_path, "wb") as f:
            f.write(contents)
    except Exception as e:
        logger.error(f"Failed to save SWIFT file for payment {payment_id}: {str(e)}")
        raise HTTPException(status_code=500, detail="Failed to save SWIFT file")

    swift_id = f"swift_{payment_id}_{os.path.basename(swift_path)}"

    APService.upload_swift(payment_id, swift_id, current_user.id)

    relative_path = f"/uploads/{settings.SWIFT_SUBDIR}/{safe_filename}"

    return {
        "success": True,
        "swift_id": swift_id,
        "path": relative_path,
        "message": "SWIFT copy uploaded successfully"
    }

# =============================================================================
#                          SUPPLIER PAYMENTS ENDPOINTS
# =============================================================================
@router.get("/supplier-payments")
def get_supplier_payments(
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
    fiscal_period_id: int = Query(None, description="Filter by fiscal period")
):
    """List all created supplier payments.
    Shows Ledger Account Name + Payment Mode.
    """
    try:
        query = db.query(APPayment)
        if fiscal_period_id is not None:
            query = query.filter(APPayment.fiscal_period_id == fiscal_period_id)
        payments = query.order_by(APPayment.created_at.desc()).all()
        if not payments:
            return []

        supplier_map: dict = {}
        supplier_category_map: dict = {}
        ledger_map: dict = {}        # COA Ledger mapping
        bank_map: dict = {}          # Backward compatibility only

        # ── Load Suppliers ─────────────────────────────────────────────
        try:
            purchase_db = PurchaseSessionLocal()
            try:
                supplier_keys = {p.supplier_key for p in payments if p.supplier_key is not None}
                if supplier_keys:
                    sql = f"""
                        SELECT supplier_key, supplier_name, supplier_category
                        FROM {settings.INVENTORY_DB_NAME}.supplier_master
                        WHERE supplier_key IN :keys
                    """
                    result = purchase_db.execute(text(sql), {"keys": tuple(supplier_keys)})
                    for row in result.fetchall():
                        key = str(row[0])
                        supplier_map[key] = row[1]
                        raw_category = (row[2] or '').strip().upper()
                        supplier_category_map[key] = "INTERNATIONAL" if raw_category in ["INTERNATIONAL", "FOREIGN", "IMPORT"] else "DOMESTIC"
            finally:
                purchase_db.close()
        except Exception as e:
            logger.exception("Failed to load suppliers")

        # ── Load Ledgers (COA) ─────────────────────────────────────────
        try:
            from app.models.accounting.chart_of_accounts import ChartOfAccount
            ledger_ids = {p.ledger_account_id for p in payments if p.ledger_account_id}
            if ledger_ids:
                ledgers = db.query(ChartOfAccount).filter(ChartOfAccount.id.in_(ledger_ids)).all()
                ledger_map = {str(l.id): f"{l.name} ({l.code})" for l in ledgers}
        except Exception as e:
            logger.warning(f"Failed to load COA ledgers: {e}")

        # ── Load Banks (Backward compatibility) ────────────────────────
        try:
            user_db = UserSessionLocal()
            try:
                bank_ids = {getattr(p, 'bank_id', None) for p in payments if getattr(p, 'bank_id', None)}
                if bank_ids:
                    result = user_db.execute(
                        text("SELECT bank_key, bank_name FROM bank_master WHERE bank_key IN :keys"),
                        {"keys": tuple(bank_ids)}
                    )
                    bank_map = {str(row[0]): row[1] for row in result.fetchall()}
            finally:
                user_db.close()
        except Exception as e:
            logger.exception("Failed to load banks")

        # ── Build Response ─────────────────────────────────────────────
        result = []
        for p in payments:
            supplier_key_str = str(p.supplier_key)

            # Determine Account Name (Ledger preferred)
            if p.ledger_account_id and str(p.ledger_account_id) in ledger_map:
                account_display = ledger_map[str(p.ledger_account_id)]
            elif getattr(p, 'bank_id', None):
                account_display = bank_map.get(str(p.bank_id), f"Bank #{p.bank_id}")
            else:
                account_display = "—"

            result.append({
                "id": p.id,
                "ref": p.invoice_number or f"PV-{p.id:06d}",
                "date": p.created_at.isoformat() if p.created_at else None,
                "supplier_name": supplier_map.get(supplier_key_str, "Unknown Supplier"),
                "bank_name": account_display,           # ← Shows Ledger Name (what you want)
                "payment_mode": p.payment_mode or "—",   # ← NEW: Payment Mode
                "amount": float(p.amount_need_to_pay or 0),
                "currency": getattr(p, "currency", "INR"),
                "invoices_count": 1,
                "status": (p.payment_status or "unknown").lower(),
                "payment_status": p.payment_status,
                "created_at": p.created_at.isoformat() if p.created_at else None,
                "slip_path": bool(p.slip_path),
                "supplier_category": supplier_category_map.get(supplier_key_str, "DOMESTIC"),
                "ledger_account_id": p.ledger_account_id,
            })

        logger.info(f"Returning {len(result)} supplier payments")
        return result

    except Exception as e:
        logger.exception("Critical error in /supplier-payments endpoint")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")


@router.get("/payments/{payment_id}/audit")
def get_payment_audit_logs(
    payment_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user)
):
    """Retrieve full audit trail for a specific payment."""
    logs = db.query(AuditLog).filter(
        AuditLog.entity_type == "ap_payment",
        AuditLog.entity_id == payment_id
    ).order_by(AuditLog.timestamp.desc()).all()

    return [
        {
            "id": log.id,
            "action": log.action,
            "old_value": log.old_value,
            "new_value": log.new_value,
            "user_id": log.user_id,
            "timestamp": log.timestamp.isoformat() if log.timestamp else None
        }
        for log in logs
    ]


@router.get("/payments/{payment_id}/summary", response_model=PaymentSummaryResponse)
def get_payment_summary(
    payment_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user)
):
    """
    Get read-only payment summary for modal display.
    Used to show payment details before accountant confirms completion.
    """
    try:
        payment = db.query(APPayment).filter(APPayment.id == payment_id).first()
        if not payment:
            raise HTTPException(status_code=404, detail=f"Payment {payment_id} not found")
        
        # Fetch supplier name from external database if needed
        supplier_name = payment.supplier_key or "Unknown"
        bank_name = None
        
        # Try to fetch real supplier name
        purchase_db = PurchaseSessionLocal()
        try:
            result = purchase_db.execute(
                text(f"""
                    SELECT supplier_name FROM {settings.INVENTORY_DB_NAME}.supplier_master 
                    WHERE supplier_key = :key LIMIT 1
                """),
                {'key': payment.supplier_key}
            ).fetchone()
            if result:
                supplier_name = result[0]
        finally:
            purchase_db.close()
        
        return PaymentSummaryResponse(
            id=payment.id,
            invoice_number=payment.invoice_number or f"INV-{payment.id}",
            supplier_name=supplier_name,
            amount_need_to_pay=payment.amount_need_to_pay or 0,
            currency="USD",  # Default currency, can be enhanced to fetch from external DB
            bank_name=bank_name,
            slip_path=payment.slip_path,
            payment_status=payment.payment_status or "UNKNOWN"
        )
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to fetch payment: {str(e)}")


@router.post("/payments/{payment_id}/complete", response_model=CompletePaymentResponse)
def complete_payment(
    payment_id: int,
    request: CompletePaymentRequest,
    db: Session = Depends(get_db),
    current_user=Depends(require_role(["ACCOUNTANT"]))
):
    """
    Complete payment execution — Accountant confirmation only.
    
    Restricted to: ACCOUNTANT role
    Now also supports payment_rate for Realized FX calculation.
    """
    try:
        result = APService.complete_payment(
            payment_id=payment_id,
            reference_no=request.reference_no,
            proof_file_path=request.proof_file_path,
            remarks=request.remarks,
            user_id=current_user.id,
            payment_rate=request.payment_rate
        )
        
        return CompletePaymentResponse(
            success=result.get('success', True),
            payment_id=result.get('payment_id'),
            status=result.get('status'),
            confirmed_at=result.get('confirmed_at'),
            message=result.get('message', "Payment completed successfully")
        )
    except ValueError as ve:
        logger.warning(f"Validation error completing payment {payment_id}: {ve}")
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as e:
        logger.error(f"Failed to complete payment {payment_id}: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Failed to complete payment: {str(e)}")

# ──────────────────────────────────────────────────────────────────────────────
#                             PROOF DOCUMENT UPLOAD
# ──────────────────────────────────────────────────────────────────────────────
@router.post("/payments/{payment_id}/upload-proof")
async def upload_payment_proof(
    payment_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user)
):
    """
    Upload payment proof document (bank receipt / confirmation / UTR proof)
    Allowed: PDF, JPG, PNG   |   Max size: 10MB
    """
    allowed_types = {
        "application/pdf",
        "image/jpeg",
        "image/jpg",
        "image/png"
    }

    if file.content_type not in allowed_types:
        raise HTTPException(
            status_code=400,
            detail="Invalid file type. Only PDF, JPG, PNG are allowed."
        )

    contents = await file.read()
    if len(contents) > 10 * 1024 * 1024:
        raise HTTPException(
            status_code=400,
            detail="File too large. Maximum allowed size is 10MB."
        )

    original_ext = os.path.splitext(file.filename)[1].lower() or ".pdf"
    safe_filename = f"proof_{payment_id}_{uuid4().hex[:12]}{original_ext}"

    proof_dir = os.path.join(settings.UPLOAD_BASE_DIR, settings.PROOF_SUBDIR)
    
    try:
        # Create directory if it doesn't exist
        os.makedirs(proof_dir, exist_ok=True)
    except Exception as e:
        logger.error(f"Failed to create proof directory: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail="Failed to create upload directory on server"
        )
    
    full_path = os.path.join(proof_dir, safe_filename)

    try:
        with open(full_path, "wb") as f:
            f.write(contents)
    except Exception as e:
        logger.error(f"Failed to save proof file for payment {payment_id}: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail="Failed to save uploaded file on server"
        )

    relative_path = f"/uploads/{settings.PROOF_SUBDIR}/{safe_filename}"

    return {
        "success": True,
        "path": relative_path,
        "filename": safe_filename,
        "message": "Proof document uploaded successfully"
    }


@router.post("/update-account-names")
def update_supplier_account_names(
    db: Session = Depends(get_db),
    purchase_db: Session = Depends(get_purchase_db),
):
    """
    Update existing supplier COA accounts with proper names from ExternalSupplierMaster.
    
    This endpoint:
    1. Finds all 2100-XXXX accounts (supplier payables)
    2. Fetches corresponding supplier names from ExternalSupplierMaster
    3. Updates account names to "Payables - {supplier_name}"
    4. Returns summary of updated accounts
    """
    try:
        # Find all supplier accounts (2100-XXXX)
        supplier_accounts = db.query(ChartOfAccount).filter(
            ChartOfAccount.code.like("2100-%")
        ).all()
        
        logger.info(f"[UPDATE-NAMES] Found {len(supplier_accounts)} supplier accounts to review")
        
        updated_count = 0
        skipped_count = 0
        failed_updates = []
        
        for account in supplier_accounts:
            try:
                # Extract supplier_id from code (2100-0001 → 1)
                supplier_id = int(account.code.split("-")[1])
                
                # Fetch supplier name from ExternalSupplierMaster
                supplier_master = purchase_db.query(ExternalSupplierMaster).filter_by(supplier_key=supplier_id).first()
                
                if not supplier_master:
                    logger.warning(f"[UPDATE-NAMES] Supplier {supplier_id} not found in ExternalSupplierMaster")
                    skipped_count += 1
                    continue
                
                # Build new name
                new_name = f"Payables - {supplier_master.supplier_name}"
                
                # Update if name is different
                if account.name != new_name:
                    old_name = account.name
                    account.name = new_name
                    updated_count += 1
                    logger.info(f"[UPDATED] {account.code}: '{old_name}' → '{new_name}'")
                else:
                    skipped_count += 1
                    logger.debug(f"[SKIPPED] {account.code}: name already correct")
                    
            except Exception as e:
                logger.exception(f"[UPDATE-ERROR] Failed to update {account.code}: {str(e)}")
                failed_updates.append({"code": account.code, "error": str(e)})
        
        db.commit()
        
        return {
            "status": "success",
            "total_accounts": len(supplier_accounts),
            "updated": updated_count,
            "skipped": skipped_count,
            "failed": len(failed_updates),
            "failed_updates": failed_updates,
            "message": f"Updated {updated_count} supplier accounts, skipped {skipped_count}, failed {len(failed_updates)}"
        }
        
    except Exception as e:
        logger.exception(f"Critical failure updating supplier account names")
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Update failed: {str(e)}")
