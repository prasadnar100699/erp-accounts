# backend/app/api/v1/ap_notes.py

"""
AP Notes API - Credit Notes & Debit Notes
Clean Architecture:
- Purchase DB → invoices
- Accounts DB → payments
- No cross-db joins
"""
import logging
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import text, bindparam
from typing import List, Dict
from app.core.config import settings

from app.core.security import get_current_user
from app.db.session import get_db
from app.db.purchase_db_session import get_purchase_db

from app.schemas.ap.note import APNoteCreate, APNoteResponse
from app.repositories.ap_note_repo import APNoteRepository
from app.services.ap_note_service import APNoteService

router = APIRouter(prefix="/ap/notes", tags=["ap-notes"])

logger = logging.getLogger(__name__)

# ───────────────────────────────────────────────
# 📄 LIST NOTES
# ───────────────────────────────────────────────
@router.get("/")
def list_ap_notes(
    note_type: str = None,
    transaction_mode: str = None,
    supplier_id: int = None,
    db: Session = Depends(get_db)
):
    repo = APNoteRepository(db)
    notes = repo.list_notes(
        note_type=note_type,
        transaction_mode=transaction_mode,
        supplier_id=supplier_id
    )
    return {"notes": notes}


# ───────────────────────────────────────────────
# 👤 SUPPLIERS
# ───────────────────────────────────────────────
@router.get("/suppliers")
def get_suppliers(db: Session = Depends(get_purchase_db)):
    """Get suppliers who have pending amount to pay"""
    result = db.execute(text("""
        SELECT DISTINCT 
            sm.supplier_key AS id,
            sm.supplier_name AS name
        FROM payment_waiting_list pwl
        JOIN supplier_master sm
            ON sm.supplier_key = pwl.supplier_key
        WHERE UPPER(pwl.status) = 'APPROVED'
        AND (pwl.deleted IS NULL OR pwl.deleted = 0)
        AND pwl.amount_need_to_pay > 0
        AND sm.active_status = 1
        AND sm.is_delete = 0
    """))

    return [dict(row._mapping) for row in result]


# ───────────────────────────────────────────────
# 🧾 SUPPLIER INVOICES
# ───────────────────────────────────────────────
@router.get("/suppliers/{supplier_id}/invoices")
def get_supplier_invoices(
    supplier_id: int,
    purchase_db: Session = Depends(get_purchase_db),
    accounts_db: Session = Depends(get_db)
):
    """
    Returns supplier invoices with clear distinction:
    - total_amount: Original Invoice Amount (Never changes)
    - requested_to_pay: Amount requested by Purchase team
    """

    # STEP 1 → GET INVOICES FROM PURCHASE DB
    invoice_rows = purchase_db.execute(text(f"""
        SELECT
            ci.commercial_invoice_key AS invoice_id,
            ci.invoice_number,
            ci.invoice_date,
            ci.total_amount,

            cm.currency_code,
            cm.symbol AS currency_symbol,

            pwl.amount_need_to_pay AS requested_to_pay

        FROM {settings.INVENTORY_DB_NAME}.payment_waiting_list pwl
        JOIN {settings.INVENTORY_DB_NAME}.commercial_invoice ci
            ON ci.invoice_number = pwl.invoice_number

        LEFT JOIN {settings.INVENTORY_DB_NAME}.sup_prof_inv spi
            ON spi.sup_prof_inv_key = ci.sup_prof_inv_key

        LEFT JOIN {settings.INVENTORY_DB_NAME}.purchase_order po
            ON po.purchase_order_key = spi.purchase_order_key

        LEFT JOIN {settings.USER_DB_NAME}.currency_master cm
            ON cm.currency_key = po.currency_key

        WHERE pwl.supplier_key = :supplier_id
        AND pwl.amount_need_to_pay > 0
    """), {"supplier_id": supplier_id}).mappings().all()

    if not invoice_rows:
        return []

    # STEP 2 → FETCH PAYMENTS FROM ACCOUNTS DB
    invoice_numbers = [row.invoice_number for row in invoice_rows]

    payments = accounts_db.execute(text("""
        SELECT 
            invoice_number,
            SUM(partial_paid_amount) AS paid_amount,
            SUM(credit_amount) AS credit_amount
        FROM ap_payments
        WHERE payment_status = 'CONFIRMED'
        AND invoice_number IN :invoice_numbers
        GROUP BY invoice_number
    """), {"invoice_numbers": tuple(invoice_numbers)}).fetchall()

    payment_map: Dict[str, float] = {
        p.invoice_number: float(p.paid_amount or 0)
        for p in payments
    }

    # STEP 3 → FINAL RESULT
    result = []

    for inv in invoice_rows:
        total = float(inv.total_amount or 0)
        requested = float(getattr(inv, 'requested_to_pay', 0) or 0)
        paid = payment_map.get(inv.invoice_number, 0)

        if requested <= 0:
            continue

        if requested <= 0:
            status = "PAID"
        elif requested < total:
            status = "PARTIALLY_PAID"
        else:
            status = "UNPAID"

        result.append({
            "invoice_id": inv.invoice_id,
            "invoice_number": inv.invoice_number,
            "invoice_date": inv.invoice_date,
            "currency_code": inv.currency_code,
            "currency_symbol": inv.currency_symbol,

            "total_amount": total,
            "requested_to_pay": requested,        # Main field for new UI
            "paid_amount": paid,
            "outstanding_amount": requested,      # Backward compatibility
            "payment_status": status
        })

    return result


# ───────────────────────────────────────────────
# 📦 INVOICE ITEMS
# ───────────────────────────────────────────────
@router.get("/invoices/{invoice_id}/items")
def get_invoice_items(
    invoice_id: int,
    db: Session = Depends(get_purchase_db)
):
    """Get invoice items with original price & tax details"""
    
    result = db.execute(text(f"""
        SELECT 
            cid.comm_inv_details_key AS invoice_item_id,
            cid.product_key,
            pm.product_name,
            pm.brand_name,
            pm.composition_names,
            pm.product_code,

            cid.inv_qty,
            cid.balance_qty,
            cid.unit_price,
            cid.amount,
            cid.tax_per,
            cid.tax_amount,
            cid.net_amount,

            s.batch_name,
            s.serial_name,
            s.expiry_date,
            s.manufacturing_date,
            s.total_qty AS current_stock_qty,
            w.warehouse_name

        FROM {settings.INVENTORY_DB_NAME}.commercial_invoice_details cid
        LEFT JOIN {settings.INVENTORY_DB_NAME}.product_master pm 
            ON pm.product_key = cid.product_key

        LEFT JOIN (
            SELECT 
                product_key,
                batch_name,
                serial_name,
                expiry_date,
                manufacturing_date,
                total_qty,
                warehouse_key,
                ROW_NUMBER() OVER (PARTITION BY product_key 
                                   ORDER BY expiry_date DESC, total_qty DESC, inventory_stock_key DESC) as rn
            FROM {settings.INVENTORY_DB_NAME}.inventory_stock 
            WHERE total_qty > 0
        ) s ON s.product_key = cid.product_key AND s.rn = 1

        LEFT JOIN {settings.INVENTORY_DB_NAME}.warehouse_master w 
            ON w.warehouse_key = s.warehouse_key

        WHERE cid.commercial_invoice_key = :invoice_id
          AND cid.balance_qty > 0

        ORDER BY cid.comm_inv_details_key;
    """), {"invoice_id": invoice_id})

    return [dict(row._mapping) for row in result]

# ───────────────────────────────────────────────
# ➕ CREATE NOTE (Debit Note / Credit Note)
# ───────────────────────────────────────────────
@router.post("/", response_model=dict)
def create_ap_note(
    payload: APNoteCreate,
    fiscal_period_id: int | None = None,
    db: Session = Depends(get_db),
    purchase_db: Session = Depends(get_purchase_db),
    current_user=Depends(get_current_user)
):
    try:
        service = APNoteService(
            db=db,
            purchase_db=purchase_db
        )

        note = service.create_note(
            payload,
            created_by=current_user.id,
            fiscal_period_id=payload.fiscal_period_id
        )

        # Generate voucher prefix
        prefix = "CN" if note.note_type.upper() == "CREDIT" else "DN"

        return {
            "success": True,
            "note_id": note.id,
            "voucher_number": f"{prefix}-{note.id:06d}",
            "note_type": note.note_type,
            "description": note.description,           
            "bank_key": note.bank_key,                 
            "total_amount": float(note.total_amount),
            "currency": note.currency,
            "status": note.status,
            "message": f"{note.note_type} Note created successfully"
        }

    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))

    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Failed to create note: {str(e)}"
        )


# ───────────────────────────────────────────────
# 🔍 GET SINGLE NOTE
# ───────────────────────────────────────────────
@router.get("/{note_id}", response_model=APNoteResponse)
def get_ap_note(
    note_id: int,
    db: Session = Depends(get_db)
):
    service = APNoteService(
        db=db,
        purchase_db=db
    )
    note = service.get_note(note_id)

    if not note:
        raise HTTPException(status_code=404, detail="Note not found")

    return note

@router.get("/debit-note/banks-with-ledger")
def get_banks_for_debit_note(
    db: Session = Depends(get_db)
):
    """
    Returns ONLY mapped banks with ledger details.

    Bank Name:
        → Comes from COA ledger name

    Bank Account Details:
        → Comes from company_bank_details
    """

    try:
        from app.db.user_db_session import UserSessionLocal

        user_db = UserSessionLocal()

        try:

            # ─────────────────────────────────────────────
            # STEP 1 → FETCH MAPPED BANKS
            # ─────────────────────────────────────────────

            mappings = db.execute(text("""
                SELECT
                    blm.bank_id,
                    blm.ledger_account_id,
                    coa.code AS ledger_code,
                    coa.name AS ledger_name

                FROM bank_ledger_mapping blm

                INNER JOIN chart_of_accounts coa
                    ON coa.id = blm.ledger_account_id

                WHERE coa.is_active = 1
            """)).fetchall()

            logger.info(f"Mappings fetched: {len(mappings)}")

            if not mappings:
                logger.warning("No bank ledger mappings found")
                return []

            # ─────────────────────────────────────────────
            # CREATE LOOKUP MAP
            # ─────────────────────────────────────────────

            mapping_map = {
                row.bank_id: {
                    "ledger_account_id": row.ledger_account_id,
                    "ledger_code": row.ledger_code,
                    "ledger_name": row.ledger_name,
                }
                for row in mappings
            }

            bank_ids = [int(k) for k in mapping_map.keys()]

            logger.info(f"Mapped bank ids => {bank_ids}")
            logger.info(f"USER_DB_NAME => {settings.USER_DB_NAME}")

            # ─────────────────────────────────────────────
            # DEBUG → CHECK DIRECT TABLE DATA
            # ─────────────────────────────────────────────

            debug_rows = user_db.execute(text(f"""
                SELECT
                    company_bank_details_key,
                    bank_key,
                    account_no
                FROM {settings.USER_DB_NAME}.company_bank_details
            """)).fetchall()

            logger.info(f"DIRECT BANK TABLE DATA => {debug_rows}")

            # ─────────────────────────────────────────────
            # STEP 2 → FETCH BANK DETAILS
            # ─────────────────────────────────────────────

            placeholders = ",".join(
                [str(int(x)) for x in bank_ids]
            )

            query = f"""
                SELECT
                    cbd.company_bank_details_key,
                    cbd.bank_key,
                    cbd.account_no AS account_number,
                    cbd.account_holder_name AS account_holder,
                    cbd.bank_br_name AS branch,
                    cbd.swift_code,
                    cbd.iban_code,
                    cm.currency_code

                FROM {settings.USER_DB_NAME}.company_bank_details cbd

                LEFT JOIN {settings.USER_DB_NAME}.currency_master cm
                    ON cm.currency_key = cbd.currency_key

                WHERE cbd.bank_key IN ({placeholders})

                ORDER BY cbd.company_bank_details_key DESC
            """

            logger.info(f"Final Query => {query}")

            banks = user_db.execute(
                text(query)
            ).fetchall()

            logger.info(f"Fetched bank rows => {len(banks)}")
            logger.info(f"Fetched banks data => {banks}")

            # ─────────────────────────────────────────────
            # STEP 3 → BUILD RESPONSE
            # ─────────────────────────────────────────────

            result = []

            for row in banks:

                logger.info(f"Processing bank row => {row}")

                ledger = mapping_map.get(int(row.bank_key))

                if not ledger:
                    logger.warning(
                        f"No ledger mapping found for bank_key={row.bank_key}"
                    )
                    continue

                result.append({
                    "bank_key": row.company_bank_details_key,
                    "bank_id": row.bank_key,

                    # BANK NAME FROM COA
                    "bank_name": ledger["ledger_name"],

                    # BANK DETAILS
                    "account_number": row.account_number,
                    "account_holder": row.account_holder or "",
                    "branch": row.branch or "",
                    "swift_code": row.swift_code or "",
                    "iban_code": row.iban_code or "",
                    "currency_code": row.currency_code or "",

                    # LEDGER DETAILS
                    "ledger_account_id": ledger["ledger_account_id"],
                    "ledger_code": ledger["ledger_code"],
                    "ledger_name": ledger["ledger_name"],
                })

            logger.info(
                f"Returned {len(result)} mapped bank account(s)"
            )

            return result

        finally:
            user_db.close()

    except Exception as e:
        import traceback
        traceback.print_exc()

        logger.exception(
            "Error while fetching debit note banks"
        )

        raise HTTPException(
            status_code=500,
            detail=str(e)
        )