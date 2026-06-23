# backend/app/api/v1/ar_sync_all_invoices.py

import logging
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from sqlalchemy import text
from datetime import date, datetime
from decimal import Decimal

from app.api.deps import DBSession
from app.db.sales_db_session import get_sales_db
from app.core.config import settings
from app.models.ar.ar_invoice_state import ARInvoiceState
from app.services.company_service import get_company_base_currency

logger = logging.getLogger(__name__)

router = APIRouter(tags=["AR Sync"])


# ───────────────────────────────────────────────
# SYNC ALL CUSTOMER INVOICES (NO HARDCODING)
# ───────────────────────────────────────────────
@router.post("/sync-all-customer-invoices")
def sync_all_customer_invoices(
    db: DBSession,
    sales_db: Session = Depends(get_sales_db),
    company_key: int = Query(..., description="Company Key"),
):
    """
    Phase 1:
    - Sync AR invoices
    - NO GL posting
    - NO FX logic
    - NO hardcoding
    """

    try:
        logger.info("[SYNC-AR] Starting invoice sync...")

        # 🔹 Get base currency dynamically
        base_currency = get_company_base_currency(db, company_key)

        # ── Step 1: Fetch clients ─────────────────────────────
        client_rows = sales_db.execute(text(f"""
            SELECT DISTINCT client_id
            FROM {settings.SALES_DB_NAME}.sales_head
            WHERE approval_status = 'APPROVED'
        """)).fetchall()

        client_ids = [row.client_id for row in client_rows]

        total_invoices = 0
        total_created = 0
        total_updated = 0
        errors = []

        # ── Step 2: Process clients ─────────────────────────────
        for client_id in client_ids:

            try:
                invoices = sales_db.execute(text(f"""
                    SELECT 
                        sales_inv_id,
                        sales_inv_no,
                        invoice_date,
                        final_amount,
                        final_total,
                        company_key
                    FROM {settings.SALES_DB_NAME}.sales_head
                    WHERE client_id = :client_id
                    AND approval_status = 'APPROVED'
                """), {"client_id": client_id}).fetchall()

                total_invoices += len(invoices)

                for inv in invoices:
                    try:
                        invoice_date = (
                            inv.invoice_date.date()
                            if isinstance(inv.invoice_date, datetime)
                            else inv.invoice_date or date.today()
                        )

                        final_total = Decimal(
                            str(inv.final_total or inv.final_amount or 0)
                        )

                        # 🔹 No currency in source → use base currency
                        currency_code = base_currency
                        exchange_rate = Decimal("1")

                        existing = db.query(ARInvoiceState).filter_by(
                            source_invoice_id=inv.sales_inv_id
                        ).first()

                        if existing:
                            # 🔁 UPDATE
                            existing.invoice_no = inv.sales_inv_no or f"INV-{inv.sales_inv_id}"
                            existing.invoice_date = invoice_date
                            existing.client_id = client_id
                            existing.company_key = str(inv.company_key)
                            existing.invoice_amount = final_total
                            existing.outstanding_amount = final_total - (existing.received_amount or 0)
                            existing.currency_code = currency_code
                            existing.exchange_rate = exchange_rate
                            existing.base_amount = final_total
                            existing.base_outstanding = final_total
                            existing.updated_at = datetime.utcnow()

                            total_updated += 1

                        else:
                            # ➕ INSERT
                            new_inv = ARInvoiceState(
                                source_invoice_id=inv.sales_inv_id,
                                invoice_no=inv.sales_inv_no or f"INV-{inv.sales_inv_id}",
                                invoice_date=invoice_date,
                                due_date=invoice_date,
                                client_id=client_id,
                                company_key=str(inv.company_key),

                                invoice_amount=final_total,
                                outstanding_amount=final_total,
                                received_amount=0,
                                payment_status="UNPAID",

                                currency_code=currency_code,
                                exchange_rate=exchange_rate,
                                base_amount=final_total,
                                base_outstanding=final_total
                            )

                            db.add(new_inv)
                            db.flush()

                            total_created += 1

                    except Exception as inv_error:
                        logger.exception(f"[INV-ERROR] Invoice {inv.sales_inv_id}")
                        errors.append(f"Invoice {inv.sales_inv_id}: {str(inv_error)}")

            except Exception as client_error:
                logger.exception(f"[CLIENT-ERROR] Client {client_id}")
                errors.append(f"Client {client_id}: {str(client_error)}")

        # ✅ COMMIT ONCE
        db.commit()

        return {
            "status": "success",
            "clients_processed": len(client_ids),
            "total_invoices": total_invoices,
            "created": total_created,
            "updated": total_updated,
            "errors_count": len(errors),
            "errors_sample": errors[:10]
        }

    except Exception as e:
        db.rollback()
        logger.exception("[SYNC-AR-CRITICAL]")
        raise HTTPException(status_code=500, detail=str(e))