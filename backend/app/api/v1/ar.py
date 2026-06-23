# backend/app/api/v1/ar.py
"""
AR API Endpoints - Accounts Receivable REST API.

Provides complete AR functionality following Tally Prime principles:
- Receipt lifecycle management
- Invoice payment status tracking
- AR aging reporting
- Audit trail access
- GL integration

All operations are immutable and auditable.
"""

from fastapi import Body

import logging
from fastapi import APIRouter, Depends, HTTPException, Query, status, Header
from sqlalchemy.orm import Session
from sqlalchemy import text, bindparam
from datetime import date, timedelta, datetime
from decimal import Decimal
from typing import List, Optional
from app.api.deps import DBSession, CurrentUser, AccountantUser
from pydantic import BaseModel, Field
from app.models.bank_ledger_mapping import BankLedgerMapping
from sqlalchemy import func, and_, or_, case
# ManualAdjustmentPayload model for /manual-adjust endpoint
class ManualAdjustmentPayload(BaseModel):
    client_id: int
    invoice_state_id: int
    amount: Decimal
    from_type: str
    company_key: Optional[str] = "ABC"
    remarks: Optional[str] = None
from app.models.bank_ledger_mapping import BankLedgerMapping
from app.models.accounting.chart_of_accounts import ChartOfAccount
from app.models.integration.sales_client_master import SalesClientMaster
from app.db.session import get_db
from app.core.config import settings
from app.db.sales_db_session import get_sales_db
from app.db.purchase_db_session import get_purchase_db
from app.repositories.ar_repo import ARRepo
from app.schemas.ar.sales_invoice import SalesInvoiceCreate, SalesInvoiceResponse
from app.schemas.ar.customer import CustomerResponse
from app.services.ledger_service import fetch_general_ledger
from app.services.ar_service import ARService
from app.models.ar.ar_invoice_state import ARInvoiceState
from app.schemas.ar import (
    ReceiptCreateRequest,
    ReceiptConfirmRequest,
    ReceiptReversalRequest,
    ReceiptResponse,
    ReceiptListResponse,
    InvoicePaymentStatus,
    ARAging,
)
from app.schemas.ar.receipt import ReceiptAllocateRequest, ReceiptAllocationResponse
from app.core.exceptions import (
    ValidationError,
    RecordNotFoundError,
    StateTransitionError,
    ImmutabilityError,
    AuthorizationError,
)

from fastapi.responses import StreamingResponse
import io
from app.schemas.ar.receipt import ReceiptCreateRequest
from app.models.ar.ar_receipt import ReceiptStatus
from app.core.exceptions import RecordNotFoundError

# ────────────────────────────────────────────────
# Define the model HERE (or move to app/schemas/ar.py and import)
# ────────────────────────────────────────────────
class AgingInvoiceItem(BaseModel):
    invoice_state_id: int
    invoice_no: Optional[str] = None
    invoice_date: Optional[str] = None     
    due_date: Optional[str] = None
    outstanding_amount: float
    aging_bucket: str                     
    days_overdue: int

    class Config:
        from_attributes = True

# ────────────────────────────────────────────────
# Customer-level AR Aging Summary (main table data)
# ────────────────────────────────────────────────
class AgingCustomerSummary(BaseModel):
    client_id: int
    customerName: str
    amount_0_30: float               # matches frontend field name
    amount_31_60: float
    amount_61_90: float
    amount_90plus: float             # note: "90plus" not "90+"
    total_outstanding: float
    open_invoice_count: int
    oldest_bucket: str               # "current", "0-30", "31-60", "61-90", "90+"
    has_overdue: bool

    class Config:
        from_attributes = True

logger = logging.getLogger(__name__)

# Router definition
router = APIRouter(tags=["Accounts Receivable"])

# ========== HELPER FUNCTIONS ==========

def safe_float(value):
    """Safely convert any value to float, returning 0.0 on failure"""
    if not value:
        return 0.0
    try:
        return float(value)
    except (ValueError, TypeError):
        return 0.0


# ========== HEALTH & STATUS ENDPOINTS ==========

@router.get("/health")
async def ar_health_check():
    """
    Health check for AR module.
    
    Returns:
        Status of AR service
    """
    return {
        "status": "ok",
        "service": "Accounts Receivable",
        "version": "1.0.0"
    }


@router.get("/sales-db-health")
async def sales_db_health_check(sales_db: Session = Depends(get_sales_db)):
    """
    Health check for Sales DB connection.
    
    Returns:
        Connection status of sales database
    """
    try:
        result = sales_db.execute(text("SELECT 1"))
        return {
            "status": "ok",
            "message": "Sales database connection successful"
        }
    except Exception as e:
        logger.error(f"Sales DB health check failed: {str(e)}")
        return {
            "status": "error",
            "message": f"Sales database connection failed: {str(e)}"
        }

# ========= BANKS & LEDGER MAPPING ENDPOINTS ==========

@router.get("/banks/mapped", response_model=list[dict])
def get_mapped_banks(db: Session = Depends(get_db)):
    """
    Returns mapped banks with real names from company_bank_details
    """
    try:
        from app.db.user_db_session import UserSessionLocal
        from app.core.config import settings
        from sqlalchemy import text

        user_session = UserSessionLocal()                   # ← session
        user_db_name  = settings.USER_DB_NAME               # ← string (db name)

        try:
            query = text(f"""
                SELECT DISTINCT
                    blm.bank_id,

                    COALESCE(
                        cbd.bank_name,
                        coa.name,
                        CONCAT('Bank #', blm.bank_id)
                    ) AS bank_name,

                    cbd.swift_code,

                    blm.ledger_account_id,

                    coa.code AS ledger_code,
                    coa.name AS ledger_name,
                    coa.currency,

                    COALESCE(
                        (
                            SELECT SUM(
                                gle.debit - gle.credit
                            )
                            FROM general_ledger_entries gle
                            WHERE gle.account_id =
                                blm.ledger_account_id
                        ),
                        0
                    ) AS balance

                FROM bank_ledger_mapping blm

                LEFT JOIN chart_of_accounts coa
                    ON blm.ledger_account_id = coa.id

                LEFT JOIN {user_db_name}.company_bank_details cbd
                    ON blm.bank_id = cbd.bank_key

                WHERE blm.is_default = 1

                ORDER BY bank_name
            """)
            
            # Important: execute on MAIN db session (db), not user_session
            result = db.execute(query).fetchall()

            return [
                {
                    "bank_id": int(row.bank_id),
                    "bank_name": row.bank_name,
                    "swift_code": row.swift_code,

                    "ledger_account_id": int(
                        row.ledger_account_id
                    ),

                    "ledger_code": row.ledger_code,
                    "ledger_name": row.ledger_name,

                    "currency": row.currency,
                    "balance": float(
                        row.balance or 0
                    ),
                }
                for row in result
            ]

        finally:
            user_session.close()           # ← close the SESSION, not the name

    except Exception as e:
        logger.exception("Failed to load mapped banks")
        raise HTTPException(
            status_code=500,
            detail=f"Error loading mapped banks: {str(e)}"
        )

# ========= RECEIPT MANAGEMENT ENDPOINTS ==========
# All receipt operations are designed to be immutable and auditable, following Tally Prime principles.
# ========== Receipt Creation, Confirmation, Reversal, and Allocation ==========
@router.post("/receipts", status_code=status.HTTP_201_CREATED)
async def create_receipt(
    payload: dict = Body(...),
    db: Session = Depends(get_db),
    sales_db: Session = Depends(get_sales_db),
    authorization: Optional[str] = Header(None, alias="Authorization"),
):
    """Create a new receipt with STI integration support"""
    try:
        # Extract Bearer token from Authorization header
        auth_token = None
        if authorization and authorization.startswith("Bearer "):
            auth_token = authorization.split("Bearer ")[1].strip()

        # Pass token to service layer for STI call
        if auth_token:
            payload["auth_token"] = auth_token

        service = ARService(db, sales_db)
        result = service.receive_payment(payload)

        db.commit()
        sales_db.commit()

        return {
            "success": True,
            "receipt_no": result.get("receipt_no"),
            "message": "Payment recorded successfully",
            "data": result
        }

    except ValidationError as ve:
        db.rollback()
        sales_db.rollback()
        raise HTTPException(status_code=400, detail=str(ve))

    except Exception as e:
        db.rollback()
        sales_db.rollback()
        logger.exception("Error in create_receipt")
        raise HTTPException(status_code=500, detail=str(e))
    

@router.get("/receipts", response_model=dict)
async def list_receipts(
    client_id: Optional[int] = Query(None),
    status: Optional[str] = Query(None),
    date_from: Optional[date] = Query(None),
    date_to: Optional[date] = Query(None),
    fiscal_period_id: Optional[int] = Query(None),
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
    sales_db: Session = Depends(get_sales_db)
):
    """
    List receipts - NO company_key filtering or validation.
    Shows ALL data from all companies.
    """
    try:
        service = ARService(db, sales_db)
        
        status_enum = None
        if status:
            try:
                status_enum = ReceiptStatus(status.upper())
            except ValueError:
                raise HTTPException(status_code=400, detail="Invalid status")

        receipts, total = service.list_receipts_enhanced(
            client_id=client_id,
            status=status_enum,
            date_from=date_from,
            date_to=date_to,
            fiscal_period_id=fiscal_period_id,
            skip=(page - 1) * limit,
            limit=limit
        )

        return {
            "data": receipts,
            "total": total,
            "page": page,
            "limit": limit,
            "total_pages": (total + limit - 1) // limit,
            "has_next": page * limit < total,
            "has_prev": page > 1
        }
   
    except Exception as e:
        logger.exception("Error listing receipts")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")


@router.post("/receipts/{receipt_id}/approve")
def approve_receipt(
    receipt_id: int,
    db: Session = Depends(get_db),
    sales_db: Session = Depends(get_sales_db),
    current_user: str = "prasad@example.com"
):
    try:
        service = ARService(db, sales_db)
        receipt = service.approve_receipt(receipt_id, approved_by=current_user)
        
        return {
            "success": True,
            "receipt_no": receipt.receipt_no,
            "status": "RECEIPT_CONFIRMED",
            "message": "Receipt approved and posted to GL successfully"
        }
    except Exception as e:
        logger.exception(f"Approve failed for receipt {receipt_id}")
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/receipts/{receipt_id}/confirm", response_model=ReceiptResponse)
async def confirm_receipt(
    receipt_id: int,
    request: Optional[ReceiptConfirmRequest] = Body(None),  # ← Optional + None default
    db: Session = Depends(get_db),
    sales_db: Session = Depends(get_sales_db),
    current_user: str = Depends(lambda: "test_accountant"),
    current_user_roles: list = Depends(lambda: ["ACCOUNTANT"]),
):
    """
    Confirm a receipt (pure state transition).
    No proof required here — proof should be attached at creation time.
    """
    try:
        service = ARService(db, sales_db)
        
        # If no body provided (or empty), use empty/default request
        confirm_request = request or ReceiptConfirmRequest()

        receipt = service.confirm_receipt(
            receipt_id=receipt_id,
            request=confirm_request,
            confirmed_by=current_user,
            current_user_roles=current_user_roles,
            ip_address=None
        )
        
        logger.info(f"Receipt {receipt.receipt_no} confirmed by {current_user}")
        return receipt
    
    except StateTransitionError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except RecordNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except AuthorizationError as e:
        raise HTTPException(status_code=403, detail=str(e))
    except Exception as e:
        logger.error(f"Error confirming receipt: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail="Internal server error")

@router.post("/manual-adjust")
def manual_adjust(
    payload: ManualAdjustmentPayload,
    db: DBSession,
    current_user: AccountantUser,
    sales_db: Session = Depends(get_sales_db),
):
    try:
        service = ARService(db, sales_db)

        result = service.manual_adjust_on_account_to_invoice(
            client_id=payload.client_id,
            company_key=payload.company_key or "ABC",
            invoice_state_id=payload.invoice_state_id,
            adjust_amount=Decimal(str(payload.amount)),
            from_type=payload.from_type,
            remarks=payload.remarks or "",
            performed_by=current_user.sub
        )

        db.commit()
        return result

    except ValidationError as ve:
        raise HTTPException(status_code=400, detail=str(ve))   # ← Clean string message
    except RecordNotFoundError as rnfe:
        raise HTTPException(status_code=404, detail=str(rnfe))
    except Exception as e:
        logger.exception("Manual adjustment failed")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")

@router.get("/sync-status")
def get_sync_status(
    db: DBSession,
    sales_db: Session = Depends(get_sales_db),
):
    """
    Diagnostic endpoint: Shows which clients have approved invoices 
    and whether their COA accounts exist.
    
    Helps identify why sync might be incomplete.
    """
    try:
        # Get all unique client_ids with APPROVED invoices
        unique_clients_sql = text(f"""
            SELECT DISTINCT client_id, COUNT(*) as invoice_count
            FROM {settings.SALES_DB_NAME}.sales_head
            WHERE approval_status = 'APPROVED'
            GROUP BY client_id
            ORDER BY client_id
        """)
        
        client_rows = sales_db.execute(unique_clients_sql).fetchall()
        
        client_status = []
        accounts_to_create = []
        
        for row in client_rows:
            client_id = row.client_id
            invoice_count = row.invoice_count
            account_code = f"1200-{client_id:04d}"
            
            # Check if COA account exists
            existing_account = db.query(ChartOfAccount).filter_by(code=account_code).first()
            
            status = {
                "client_id": client_id,
                "account_code": account_code,
                "invoice_count": invoice_count,
                "coa_account_exists": existing_account is not None,
                "account_id": existing_account.id if existing_account else None,
                "account_name": existing_account.name if existing_account else None
            }
            
            client_status.append(status)
            
            if not existing_account:
                accounts_to_create.append(account_code)
        
        logger.info(f"[SYNC-STATUS] Total clients: {len(client_rows)} | Existing accounts: {len(client_rows) - len(accounts_to_create)} | To create: {accounts_to_create}")
        
        return {
            "status": "success",
            "total_clients_with_approved_invoices": len(client_rows),
            "accounts_existing": len(client_rows) - len(accounts_to_create),
            "accounts_to_create": len(accounts_to_create),
            "accounts_missing": accounts_to_create,
            "client_status": client_status,
            "message": f"Found {len(client_rows)} clients with approved invoices | {len(accounts_to_create)} accounts to create"
        }
    
    except Exception as e:
        logger.exception("[SYNC-STATUS-ERROR]")
        raise HTTPException(status_code=500, detail=f"Status check failed: {str(e)}")

# @router.post("/sync-all-customer-invoices")
# def sync_all_customer_invoices(
#     db: DBSession,
#     sales_db: Session = Depends(get_sales_db),
# ):
#     try:
#         logger.info("[SYNC-ALL] Starting invoice sync...")

#         # ── Step 1: Fetch all clients ─────────────────────────────
#         client_rows = sales_db.execute(text(f"""
#             SELECT DISTINCT client_id
#             FROM {settings.SALES_DB_NAME}.sales_head
#             WHERE approval_status = 'APPROVED'
#         """)).fetchall()

#         client_ids = [row.client_id for row in client_rows]

#         logger.info(f"[SYNC-ALL] Clients found: {len(client_ids)}")

#         all_sync_results = {}

#         total_invoices = 0
#         total_ar_states_created = 0
#         total_gl_posted = 0
#         total_gl_failed = 0

#         with db.begin():
#             ar_service = ARService(db, sales_db)

#             # ── Step 2: Loop Clients ─────────────────────────────
#             for client_id in client_ids:

#                 client_result = {
#                     "client_id": client_id,
#                     "invoices_found": 0,
#                     "ar_states_created": 0,
#                     "gl_posted": 0,
#                     "gl_failed": 0,
#                     "error": None
#                 }

#                 try:
#                     invoices = sales_db.execute(text(f"""
#                         SELECT 
#                             sales_inv_id,
#                             sales_inv_no,
#                             invoice_date,
#                             final_amount,
#                             final_total,
#                             tax_amount
#                         FROM {settings.SALES_DB_NAME}.sales_head
#                         WHERE client_id = :client_id
#                         AND approval_status = 'APPROVED'
#                     """), {"client_id": client_id}).fetchall()

#                     client_result["invoices_found"] = len(invoices)
#                     total_invoices += len(invoices)

#                     # ── Step 3: Loop invoices ─────────────────────
#                     for inv in invoices:
#                         try:
#                             invoice_date = (
#                                 inv.invoice_date.date()
#                                 if isinstance(inv.invoice_date, datetime)
#                                 else inv.invoice_date or date.today()
#                             )

#                             final_amount = Decimal(str(inv.final_amount or 0))
#                             final_total = Decimal(str(inv.final_total or final_amount))
#                             tax_amount = Decimal(str(inv.tax_amount or 0))

#                             existing = db.query(ARInvoiceState).filter_by(
#                                 source_invoice_id=inv.sales_inv_id
#                             ).first()

#                             if existing:
#                                 # 🔁 UPDATE
#                                 existing.invoice_no = inv.sales_inv_no or f"INV-{inv.sales_inv_id}"
#                                 existing.invoice_date = invoice_date
#                                 existing.client_id = client_id
#                                 existing.company_key = "ABC"
#                                 existing.invoice_amount = final_total
#                                 existing.outstanding_amount = final_total - (existing.received_amount or 0)
#                                 existing.updated_at = datetime.utcnow()

#                             else:
#                                 # ➕ INSERT
#                                 new_inv = ARInvoiceState(
#                                     source_invoice_id=inv.sales_inv_id,
#                                     invoice_no=inv.sales_inv_no or f"INV-{inv.sales_inv_id}",
#                                     invoice_date=invoice_date,
#                                     due_date=invoice_date,
#                                     client_id=client_id,
#                                     company_key="ABC",
#                                     invoice_amount=final_total,
#                                     outstanding_amount=final_total,
#                                     received_amount=0,
#                                     payment_status="UNPAID",
#                                     currency_code="USD",  # TEMP
#                                     exchange_rate=1.0,    # TEMP
#                                     base_amount=final_total,
#                                     base_outstanding=final_total
#                                 )

#                                 db.add(new_inv)
#                                 db.flush()

#                                 client_result["ar_states_created"] += 1
#                                 total_ar_states_created += 1

#                             # ── Step 4: GL Posting ───────────────
#                             try:
#                                 gl_result = ar_service.post_sales_invoice_on_approval(
#                                     sales_inv_id=inv.sales_inv_id,
#                                     sales_inv_no=inv.sales_inv_no or f"INV-{inv.sales_inv_id}",
#                                     client_id=client_id,
#                                     invoice_date=invoice_date,
#                                     final_amount=final_amount,
#                                     final_total=final_total,
#                                     tax_amount=tax_amount,
#                                     company_key="ABC",
#                                     performed_by_id=0,
#                                     performed_by_name="sync-all",
#                                     currency="USD"
#                                 )

#                                 if gl_result.get("status") in ("posted", "duplicate"):
#                                     client_result["gl_posted"] += 1
#                                     total_gl_posted += 1
#                                 else:
#                                     client_result["gl_failed"] += 1
#                                     total_gl_failed += 1

#                             except Exception:
#                                 logger.exception(f"[GL-ERROR] Invoice {inv.sales_inv_id}")
#                                 client_result["gl_failed"] += 1
#                                 total_gl_failed += 1

#                         except Exception:
#                             logger.exception(f"[INV-ERROR] Invoice {inv.sales_inv_id}")
#                             client_result["gl_failed"] += 1
#                             total_gl_failed += 1

#                     # ✅ Important: assign inside try
#                     all_sync_results[client_id] = client_result

#                 except Exception as client_error:
#                     logger.exception(f"[CLIENT-ERROR] Client {client_id}")
#                     client_result["error"] = str(client_error)

#                     # ✅ also assign in except
#                     all_sync_results[client_id] = client_result

#         logger.info("[SYNC-ALL] Completed successfully")

#         return {
#             "status": "success",
#             "total_clients": len(client_ids),
#             "total_invoices": total_invoices,
#             "ar_states_created": total_ar_states_created,
#             "gl_posted": total_gl_posted,
#             "gl_failed": total_gl_failed,
#             "results": all_sync_results
#         }

#     except Exception as e:
#         logger.exception("[SYNC-ALL-CRITICAL]")
#         raise HTTPException(status_code=500, detail=str(e))




@router.post("/customers/{client_id}/sync-invoices")
def sync_customer_invoices(
    client_id: int,
    db: DBSession,
    sales_db: Session = Depends(get_sales_db),
):
    """
    Sync approved invoices from sales system to AR + post GL entries.
    
    This endpoint:
    1. Fetches all APPROVED invoices for the customer from sales_head
    2. Creates ar_invoice_state records (if not exist)
    3. Posts SALES_INVOICE GL events (Dr customer_ledger, Cr Sales/Tax)
    4. Auto-creates customer COA account (1200-XXXX) if needed
    5. Returns detailed sync results per invoice
    """
    try:
        # ── Fetch all APPROVED invoices ────────────────────────────────────
        approved_invoices_sql = text(f"""
            SELECT 
                sales_inv_id, 
                sales_inv_no, 
                invoice_date, 
                final_amount,
                final_total,
                tax_amount
            FROM {settings.SALES_DB_NAME}.sales_head
            WHERE client_id = :client_id AND approval_status = 'APPROVED'
            ORDER BY sales_inv_id DESC
        """)
        
        invoices = sales_db.execute(approved_invoices_sql, {"client_id": client_id}).fetchall()
        
        logger.info(f"[SYNC-AR] Found {len(invoices)} APPROVED invoices for client {client_id}")
        
        sync_details = []
        synced_count = posted_count = failed_posting_count = 0
        accounts_auto_created = []  # Track auto-created customer COA accounts
        
        with db.begin():
            ar_service = ARService(db, sales_db)
            
            # Check if customer COA account needs to be auto-created
            customer_account_code = f"1200-{client_id:04d}"
            existing_account = db.query(ChartOfAccount).filter_by(code=customer_account_code).first()
            
            if not existing_account:
                logger.info(f"[COA-AUTO-CREATE] Customer account {customer_account_code} will be auto-created on first GL posting")
                accounts_auto_created.append(customer_account_code)
            
            for inv in invoices:
                try:
                    existing = db.query(ARInvoiceState).filter_by(
                        source_invoice_id=inv.sales_inv_id
                    ).first()
                    
                    ar_state_created = False
                    invoice_date = inv.invoice_date.date() if isinstance(inv.invoice_date, datetime) else inv.invoice_date or date.today()
                    final_amount = Decimal(str(inv.final_amount or 0))
                    
                    if not existing:
                        due_date = invoice_date + timedelta(days=30)
                        ar_state = ARInvoiceState(
                            source_invoice_id=inv.sales_inv_id,
                            invoice_no=inv.sales_inv_no or f"INV-{inv.sales_inv_id}",
                            invoice_date=invoice_date,
                            due_date=due_date,
                            client_id=client_id,
                            company_key="ABC",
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
                        db.flush()
                        ar_state_created = True
                        synced_count += 1

                    # Always attempt GL posting (even if AR state existed)
                    gl_result = ar_service.post_sales_invoice_on_approval(
                        sales_inv_id=inv.sales_inv_id,
                        sales_inv_no=inv.sales_inv_no or f"INV-{inv.sales_inv_id}",
                        client_id=client_id,
                        invoice_date=invoice_date,
                        final_amount=final_amount,
                        final_total=Decimal(str(inv.final_total or final_amount)),
                        tax_amount=Decimal(str(inv.tax_amount or 0)),
                        company_key="ABC",
                        performed_by_id=0,
                        performed_by_name="sync-invoices",
                        currency="USD"
                    )

                    sync_details.append({
                        "sales_inv_id": inv.sales_inv_id,
                        "sales_inv_no": inv.sales_inv_no or f"INV-{inv.sales_inv_id}",
                        "invoice_date": invoice_date.isoformat(),
                        "amount": float(final_amount),
                        "ar_state_created": ar_state_created,
                        "gl_posting": gl_result
                    })

                    if gl_result["status"] in ("posted", "duplicate"):
                        posted_count += 1
                    else:
                        failed_posting_count += 1

                except Exception as e:
                    logger.exception(f"Error processing invoice {inv.sales_inv_id}")
                    sync_details.append({
                        "sales_inv_id": inv.sales_inv_id,
                        "sales_inv_no": inv.sales_inv_no or f"INV-{inv.sales_inv_id}",
                        "ar_state_created": False,
                        "gl_posting": {"status": "error", "error": str(e)}
                    })
                    failed_posting_count += 1

            db.commit()

        return {
            "status": "success",
            "synced": synced_count,
            "gl_posted": posted_count,
            "gl_failed": failed_posting_count,
            "total_processed": len(invoices),
            "coa_accounts_auto_created": accounts_auto_created,
            "details": sync_details,
            "message": f"Processed {len(invoices)} invoices | Created {synced_count} AR states | GL posted {posted_count} | Auto-created accounts: {', '.join(accounts_auto_created) if accounts_auto_created else 'none'}"
        }

    except Exception as e:
        logger.exception(f"Critical sync failure for client {client_id}")
        raise HTTPException(status_code=500, detail=f"Sync failed: {str(e)}")


@router.get("/receipts/{receipt_id}/pdf")
async def get_receipt_pdf(
    receipt_id: int,
    disposition: str = Query("inline", regex="^(inline|attachment)$"),
    db: Session = Depends(get_db),
    sales_db: Session = Depends(get_sales_db),
):
    service = ARService(db, sales_db)
    
    receipt = service.repo.get_receipt(receipt_id)
    
    if not receipt:
        raise HTTPException(404, "Receipt not found")
    
    if receipt.receipt_status != ReceiptStatus.RECEIPT_CONFIRMED:
        raise HTTPException(
            400,
            f"Only confirmed receipts can be viewed. Status: {receipt.receipt_status.value}"
        )

    # ─── SAFE FILENAME HANDLING ────────────────────────────────
    receipt_no_safe = receipt.receipt_no
    if receipt_no_safe is None:
        logger.warning(f"Receipt ID {receipt_id} has NULL receipt_no → using fallback")
        receipt_no_safe = f"RCP-{receipt_id:06d}"   # e.g. RCP-000003

    # Replace slashes and make filename safe
    safe_no = receipt_no_safe.replace('/', '_').replace('\\', '_')

    pdf_bytes = service.generate_receipt_pdf(receipt)
    
    filename = f"Receipt_{safe_no}.pdf"

    headers = {
        "Content-Type": "application/pdf",
        "Content-Disposition": f'{disposition}; filename="{filename}"',
        "Cache-Control": "no-cache, no-store, must-revalidate",
        "Pragma": "no-cache",
        "Expires": "0",
    }

    return StreamingResponse(
        io.BytesIO(pdf_bytes),
        media_type="application/pdf",
        headers=headers
    )

async def reverse_receipt(
    receipt_id: int,
    request: ReceiptReversalRequest,
    db: Session = Depends(get_db),
    sales_db: Session = Depends(get_sales_db),
    current_user: str = Depends(lambda: "test_user")  # TODO: Add approval check
):
    """
    Reverse a confirmed receipt (rare, requires approval).
    
    **Business Rules:**
    - Only RECEIPT_CONFIRMED can be reversed
    - Reversal is permanent
    - GL reversal entry must be posted
    - Reason is mandatory for audit
    
    **Args:**
    - receipt_id: Receipt ID to reverse
    - request: Reversal reason and details
    - current_user: User reversing
    
    **Returns:**
    - ReceiptResponse with reversed receipt
    
    **Raises:**
    - 400: StateTransitionError if receipt not confirmed
    - 404: Receipt not found
    """
    try:
        service = ARService(db, sales_db)
        receipt = service.reverse_receipt(
            receipt_id=receipt_id,
            request=request,
            reversed_by=current_user,
            ip_address=None
        )
        logger.warning(f"Receipt {receipt.receipt_no} reversed by {current_user}")
        return receipt
    
    except StateTransitionError as e:
        logger.warning(f"State transition error: {str(e)}")
        raise HTTPException(status_code=400, detail=str(e))
    except RecordNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        logger.error(f"Error reversing receipt: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail="Internal server error")


@router.post("/receipts/{receipt_id}/allocate", response_model=ReceiptAllocationResponse)
async def allocate_receipt(
    receipt_id: int,
    request: ReceiptAllocateRequest,
    db: Session = Depends(get_db),
    sales_db: Session = Depends(get_sales_db),
    current_user: str = Depends(lambda: "test_accountant")
):
    """
    Allocate a confirmed receipt to invoices or to on-account/advance.
    """
    try:
        service = ARService(db, sales_db)
        resp = service.allocate_receipt(receipt_id=receipt_id, request=request, allocated_by=current_user)
        return resp
    except ValidationError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except RecordNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except StateTransitionError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.error(f"Error allocating receipt: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail="Internal server error")


# ========== RECEIPT RETRIEVAL ENDPOINTS ==========

@router.get("/receipts/{receipt_id}", response_model=ReceiptResponse)
async def get_receipt(
    receipt_id: int,
    db: Session = Depends(get_db),
    sales_db: Session = Depends(get_sales_db)
):
    """
    Get receipt by ID.
    
    **Args:**
    - receipt_id: Receipt ID
    
    **Returns:**
    - ReceiptResponse with complete receipt details
    
    **Raises:**
    - 404: Receipt not found
    """
    try:
        service = ARService(db, sales_db)
        return service.get_receipt(receipt_id)
    except RecordNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        logger.error(f"Error retrieving receipt: {str(e)}")
        raise HTTPException(status_code=500, detail="Internal server error")



# ========== INVOICE PAYMENT STATUS ENDPOINTS ==========

@router.get("/invoices/{invoice_id}/payment-status", response_model=InvoicePaymentStatus)
async def get_invoice_payment_status(
    invoice_id: int,
    db: Session = Depends(get_db),
    sales_db: Session = Depends(get_sales_db)
):
    """
    Get derived payment status for an invoice.
    
    **Computed Fields:**
    - payment_status: UNPAID | PARTIALLY_PAID | PAID
    - received_amount: SUM of confirmed receipts
    - outstanding_amount: invoice_amount - received_amount
    - aging_bucket: 0-30 | 31-60 | 61-90 | 90+
    - gl_reconciled: Whether AR GL matches
    
    **Args:**
    - invoice_id: Sales invoice ID
    
    **Returns:**
    - InvoicePaymentStatus with all derived fields
    
    **Raises:**
    - 404: Invoice not found
    """
    try:
        service = ARService(db, sales_db)
        return service.get_invoice_payment_status(invoice_id)
    except RecordNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except ValidationError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.error(f"Error getting payment status: {str(e)}")
        raise HTTPException(status_code=500, detail="Internal server error")


# ========== AR AGING ENDPOINTS ==========

@router.get("/clients/{client_id}/open-invoices", response_model=list[dict])
async def get_open_invoices(
    client_id: int,
    db: Session = Depends(get_db),
    sales_db: Session = Depends(get_sales_db)
):
    """
    Get open invoices for allocation dropdown.
    
    Queries ONLY ar_invoice_state.
    Ensures lazy creation for approved sales invoices.
    """
    try:
        service = ARService(db, sales_db)
        return service.get_open_invoices(client_id)
    except Exception as e:
        logger.error(f"Error fetching open invoices: {str(e)}")
        raise HTTPException(status_code=500, detail="Internal server error")


# ========== AUDIT TRAIL ENDPOINTS ==========

@router.get("/receipts/{receipt_id}/audit-trail", response_model=dict)
async def get_receipt_audit_trail(
    receipt_id: int,
    limit: int = Query(100, ge=1, le=1000, description="Max audit entries"),
    db: Session = Depends(get_db),
    sales_db: Session = Depends(get_sales_db)
):
    """
    Get complete audit trail for a receipt.
    
    Shows all actions on receipt:
    - RECEIPT_CREATED
    - RECEIPT_CONFIRMED
    - RECEIPT_REVERSED
    - PROOF_UPLOADED
    - GL_POSTED
    - INVOICE_ADJUSTED
    
    **Args:**
    - receipt_id: Receipt ID
    - limit: Max entries to return
    
    **Returns:**
    - List of audit log entries (ordered by timestamp DESC)
    """
    try:
        service = ARService(db, sales_db)
        logs = service.get_receipt_audit_trail(receipt_id, limit)
        
        return {
            "receipt_id": receipt_id,
            "audit_logs": logs,
            "total": len(logs)
        }
    
    except RecordNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        logger.error(f"Error retrieving audit trail: {str(e)}")
        raise HTTPException(status_code=500, detail="Internal server error")


@router.get("/customers", response_model=List[dict])
def list_ar_customers(
    skip: int = Query(0, ge=0, description="Pagination skip"),
    limit: int = Query(100, ge=1, le=500, description="Pagination limit"),
    search: Optional[str] = Query(None, description="Search by client name"),
    fiscal_period_id: Optional[int] = Query(None, description="Fiscal period ID for filtering"),
    sales_db: Session = Depends(get_sales_db),
    db: Session = Depends(get_db),  # accounts DB
):
    """
    List AR Customers
    - Primary customer source: salesdb (sales_head + client_master)
    - Financials source of truth: accounts DB (ar_invoice_state + ar_debtor_account)
    """
    try:
        # ===================================================================
        # 1. Get Fiscal Period (if provided)
        # ===================================================================
        fiscal_start = fiscal_end = None
        if fiscal_period_id:
            from app.services.fiscal_period_helper import get_fiscal_period_by_id
            period = get_fiscal_period_by_id(db, fiscal_period_id)
            if period:
                fiscal_start = period.start_date
                fiscal_end = period.end_date

        # ===================================================================
        # 2. Base Query - Customers with APPROVED invoices from salesdb
        # ===================================================================
        base_sql = """
            SELECT DISTINCT
                cm.client_id,
                cm.client_name,
                COALESCE(cm.credit_amount, 0) AS credit_amount,
                cm.credit_period
            FROM client_master cm
            INNER JOIN sales_head sh
                ON cm.client_id = sh.client_id
            WHERE 1=1
        """

        params: dict = {}

        # === IMPORTANT: Adjust this condition based on your actual data ===
        # Common possibilities:
        #   - approval_status = 'Approved'
        #   - approval_status = 'APPROVED'
        #   - approval_status IN ('Approved', 'approved')
        #   - accounting_posted = 1
        base_sql += " AND sh.approval_status = 'Approved'"   # ← Change this if needed

        if search:
            base_sql += " AND cm.client_name LIKE :search"
            params["search"] = f"%{search}%"

        # Count total
        count_sql = text(f"SELECT COUNT(*) FROM ({base_sql}) AS sub")
        total = sales_db.execute(count_sql, params).scalar() or 0

        # Paginated clients
        sql = text(base_sql + " ORDER BY cm.client_name ASC LIMIT :limit OFFSET :skip")
        params.update({"limit": limit, "skip": skip})
        client_rows = sales_db.execute(sql, params).fetchall()

        if not client_rows:
            return []

        client_ids = [row.client_id for row in client_rows]

        # ===================================================================
        # 3. Financial Aggregates from ar_invoice_state
        # ===================================================================
        aggregates_map = {}
        if client_ids:
            agg_sql = """
                SELECT 
                    ais.client_id,
                    COALESCE(SUM(ais.invoice_amount), 0) AS total_debit,
                    COALESCE(SUM(ais.received_amount), 0) AS total_credit,
                    COALESCE(SUM(ais.outstanding_amount), 0) AS total_outstanding,
                    COUNT(*) AS open_invoices
                FROM ar_invoice_state ais
                WHERE ais.client_id IN :client_ids
            """

            if fiscal_start and fiscal_end:
                agg_sql += """
                    AND ais.invoice_date >= :fiscal_start
                    AND ais.invoice_date <= :fiscal_end
                """

            agg_sql += " GROUP BY ais.client_id"

            agg_params = {"client_ids": tuple(client_ids)}
            if fiscal_start and fiscal_end:
                agg_params.update({"fiscal_start": fiscal_start, "fiscal_end": fiscal_end})

            agg_rows = db.execute(
                text(agg_sql).bindparams(bindparam("client_ids", expanding=True)),
                agg_params
            ).fetchall()

            for row in agg_rows:
                cid = int(row.client_id)
                aggregates_map[cid] = {
                    'total_debit': float(row.total_debit or 0),
                    'total_credit': float(row.total_credit or 0),
                    'total_outstanding': float(row.total_outstanding or 0),
                    'open_invoices': int(row.open_invoices or 0),
                }

        # ===================================================================
        # 4. Parked Amounts
        # ===================================================================
        parked_map = {}
        if client_ids:
            parked_sql = text("""
                SELECT 
                    client_id,
                    COALESCE(advance_amount, 0) AS advance_amount,
                    COALESCE(on_account_amount, 0) AS on_account_amount,
                    COALESCE(unallocated_amount, 0) AS unallocated_amount
                FROM ar_debtor_account
                WHERE client_id IN :client_ids
            """)

            parked_rows = db.execute(
                parked_sql.bindparams(bindparam("client_ids", expanding=True)),
                {"client_ids": tuple(client_ids)}
            ).fetchall()

            for row in parked_rows:
                parked_map[int(row.client_id)] = {
                    'advance_amount': float(row.advance_amount or 0),
                    'on_account_amount': float(row.on_account_amount or 0),
                    'unallocated_amount': float(row.unallocated_amount or 0),
                }

        # ===================================================================
        # 5. Build Response
        # ===================================================================
        debtors = []
        for row in client_rows:
            cid = row.client_id
            ar = aggregates_map.get(cid, {
                'total_debit': 0.0, 'total_credit': 0.0,
                'total_outstanding': 0.0, 'open_invoices': 0
            })
            parked = parked_map.get(cid, {
                'advance_amount': 0.0, 'on_account_amount': 0.0, 'unallocated_amount': 0.0
            })

            has_overdue = ar['total_outstanding'] > 0  # TODO: improve with due_date

            debtors.append({
                "id": str(cid),
                "name": row.client_name or "Unknown",
                "code": f"{cid}".zfill(6),
                "creditLimit": float(row.credit_amount or 0),
                "totalOutstanding": ar['total_outstanding'],
                "openInvoices": ar['open_invoices'],
                "hasOverdue": has_overdue,
                "overdueStatus": "YES" if has_overdue else "NO",
                "currency": "USD",
                "debitTotal": ar['total_debit'],
                "creditTotal": ar['total_credit'],
                "unallocated_amount": parked['unallocated_amount'],
                "advance_amount": parked['advance_amount'],
                "on_account_amount": parked['on_account_amount'],
                "type": "Debtor",
            })

        return debtors

    except Exception as e:
        logger.exception("Error listing AR debtors")
        raise HTTPException(status_code=500, detail="Failed to load debtors list")


# ========== LEGACY ENDPOINTS (For Backward Compatibility) ==========

@router.get("/sales-head-invoices", response_model=list[dict])
def get_sales_head_invoices(
    db: Session = Depends(get_db),
    sales_db: Session = Depends(get_sales_db),
    skip: int = 0,
    limit: Optional[int] = None
):
    """
    Legacy endpoint: Get approved sales invoices from SALES_DB_NAME.sales_head.
    Kept for backward compatibility.
    """
    try:
        base_sql = """
            SELECT sh.sales_inv_id, sh.approval_status, sh.client_id, cm.client_name,
                   sh.company_key, sh.final_amount, sh.final_total, sh.invoice_date,
                   sh.sales_inv_no, sh.tax_amount
            FROM sales_head sh
            LEFT JOIN client_master cm ON sh.client_id = cm.client_id
            WHERE sh.approval_status = 'APPROVED'
        """

        if limit is not None:
            sql = text(base_sql + " LIMIT :limit OFFSET :skip")
            rows = sales_db.execute(sql, {"limit": limit, "skip": skip}).fetchall()
        else:
            sql = text(base_sql)
            rows = sales_db.execute(sql).fetchall()

        result = []
        for row in rows:
            invoice_dict = {
                'sales_inv_id': row[0],
                'approval_status': row[1],
                'client_id': row[2],
                'client_name': row[3],
                'company_key': row[4],
                'final_amount': safe_float(row[5]),
                'final_total': safe_float(row[6]),
                'invoice_date': row[7].isoformat() if row[7] else None,
                'sales_inv_no': row[8] or '',
                'tax_amount': safe_float(row[9]),
                'currency': 'USD',
            }
            result.append(invoice_dict)

        return result

    except Exception as e:
        logger.error(f"Error fetching approved sales invoices: {str(e)}", exc_info=True)
        return []

@router.get("/customers/{client_id}", response_model=dict)
async def get_customer_detail(
    client_id: int,
    fiscal_period_id: Optional[int] = Query(None, description="Filter by fiscal period"),
    db: Session = Depends(get_db),           # accounting DB
    sales_db: Session = Depends(get_sales_db)  # sales DB
):
    """
    Get detailed customer (debtor) information.
    No company_key dependency.
    """
    try:
        # ── Get fiscal period dates for filtering ────────────────────────────
        fiscal_start = None
        fiscal_end = None
        if fiscal_period_id:
            from app.services.fiscal_period_helper import get_fiscal_period_by_id
            period = get_fiscal_period_by_id(db, fiscal_period_id)
            if period:
                fiscal_start = period.start_date
                fiscal_end = period.end_date

        # ── 1. Fetch customer master from sales database ───────────────────────
        cust_sql = text("""
            SELECT 
                client_id,
                client_name,
                client_address AS address,
                nif_no AS tax_number,
                COALESCE(credit_amount, 0) AS credit_limit,
                COALESCE(NULLIF(credit_period, ''), 30) AS credit_days,
                COALESCE(client_type, 'General') AS type
            FROM client_master
            WHERE client_id = :client_id
        """)

        cust_row = sales_db.execute(
            cust_sql,
            {"client_id": client_id}
        ).fetchone()

        if not cust_row:
            raise RecordNotFoundError(f"Customer {client_id} not found")

        # Safely parse credit days
        import re
        credit_days_raw = str(cust_row.credit_days or "").strip()
        credit_days_match = re.search(r"\d+", credit_days_raw)
        credit_days = int(credit_days_match.group()) if credit_days_match else 30

        debtor = {
            "id": str(cust_row.client_id),
            "name": cust_row.client_name or "Unknown",
            "customer_code": f"{cust_row.client_id}".zfill(6),
            "address": cust_row.address or "Not available",
            "phone": "Not available",
            "email": "Not available",
            "tax_number": cust_row.tax_number or "",
            "credit_limit": float(cust_row.credit_limit or 0),
            "credit_days": credit_days,
            "type": cust_row.type or "General",
            "currency": "USD",
            "outstanding": 0.0,
            "debitTotal": 0.0,
            "creditTotal": 0.0,
            "advance_amount": 0.0,
            "on_account_amount": 0.0,
            "unallocated_amount": 0.0,
            "total_adjusted_amount": 0.0,
            "lastPaymentDate": None,
        }

        # ── 2. Fetch AR aggregates from accounting DB ─────────────────────
        deb_sql = text("""
            SELECT 
                total_debit,
                total_credit,
                outstanding_amount,
                advance_amount,
                on_account_amount,
                unallocated_amount,
                last_payment_date
            FROM ar_debtor_account
            WHERE client_id = :client_id
            LIMIT 1
        """)

        deb_row = db.execute(deb_sql, {"client_id": client_id}).fetchone()

        if deb_row:
            total_credit = Decimal(str(deb_row.total_credit or 0))
            on_account = Decimal(str(deb_row.on_account_amount or 0))
            advance = Decimal(str(deb_row.advance_amount or 0))

            # ── Safe Total Adjusted Amount (Manual Adjustments) ──
            total_adjusted_amount = Decimal("0")
            try:
                manual_adjusted_sql = text("""
                    SELECT COALESCE(SUM(adjusted_amount), 0) as total_adjusted
                    FROM ar_manual_adjustment 
                    WHERE client_id = :client_id
                """)
                manual_row = db.execute(manual_adjusted_sql, {"client_id": client_id}).fetchone()
                if manual_row and manual_row.total_adjusted is not None:
                    total_adjusted_amount = Decimal(str(manual_row.total_adjusted))
            except Exception:
                # Table may not exist yet - safe fallback
                logger.warning(f"ar_manual_adjustment table not found for client {client_id}. Using 0.")
                total_adjusted_amount = Decimal("0")

            debtor.update({
                "debitTotal": float(deb_row.total_debit or 0),
                "creditTotal": float(total_credit),
                "advance_amount": float(advance),
                "on_account_amount": float(on_account),
                "unallocated_amount": float(deb_row.unallocated_amount or 0),
                "total_adjusted_amount": float(total_adjusted_amount),   # ← Only manual adjustments
                "lastPaymentDate": (
                    deb_row.last_payment_date.isoformat()
                    if deb_row.last_payment_date else None
                ),
            })

        # ── 3. Calculate outstanding directly from sales_head ─────────────
        params = {"client_id": client_id}

        outstanding_sql = """
        SELECT
            COALESCE(SUM(outstanding_amount), 0) AS total_outstanding,
            COALESCE(SUM(invoice_amount), 0)     AS total_debit,
            COALESCE(SUM(received_amount), 0)    AS total_credit
        FROM ar_invoice_state ais
        WHERE ais.client_id = :client_id
        """

        if fiscal_start and fiscal_end:
            outstanding_sql += """
            AND DATE(ais.invoice_date) >= :fiscal_start
            AND DATE(ais.invoice_date) <= :fiscal_end
            """
            params["fiscal_start"] = fiscal_start
            params["fiscal_end"] = fiscal_end

        outstanding_row = db.execute(text(outstanding_sql), params).fetchone()

        debtor["outstanding"] = float(
            outstanding_row.total_outstanding or 0
        )

        debtor["debitTotal"] = float(
            outstanding_row.total_debit or 0
        )

        debtor["creditTotal"] = float(
            outstanding_row.total_credit or 0
        )

        # ── 4. Fetch invoice list from sales_head (No company_key) ─────────────
        sales_invoice_sql = """
        SELECT
            ais.invoice_state_id,
            ais.source_invoice_id,
            ais.invoice_no,
            ais.invoice_date,
            ais.due_date,
            ais.invoice_amount AS final_amount,
            ais.received_amount,
            ais.outstanding_amount,
            ais.payment_status
        FROM ar_invoice_state ais
        WHERE ais.client_id = :client_id
        """

        if fiscal_start and fiscal_end:
            sales_invoice_sql += """
            AND DATE(ais.invoice_date) >= :fiscal_start
            AND DATE(ais.invoice_date) <= :fiscal_end
            """
            # Note: params already has fiscal_start/end from previous query

        sales_invoice_sql += """
            ORDER BY ais.invoice_date DESC, ais.invoice_state_id DESC
        """

        invoice_rows = db.execute(text(sales_invoice_sql), params).fetchall()

        invoices = []
        for inv in invoice_rows:
            final_amount = float(inv.final_amount or 0)
            received_amount = float(inv.received_amount or 0)
            outstanding_amount = float(inv.outstanding_amount or 0)

            # === NEW STATUS LOGIC ===
            if outstanding_amount <= 0.01:
                payment_status = "RECEIVED"
            elif received_amount > 0:
                payment_status = "PARTIALLY RECEIVED"
            else:
                payment_status = "NOT RECEIVED"

            invoice_date = inv.invoice_date.isoformat() if inv.invoice_date else None
            due_date = inv.due_date.isoformat() if inv.due_date else None

            invoices.append({
                "id": str(inv.invoice_state_id),
                "invoice_state_id": inv.invoice_state_id,
                "sales_inv_no": inv.invoice_no or f"INV-{inv.source_invoice_id}",   # ← FIXED HERE
                "invoice_date": invoice_date,
                "due_date": due_date,
                "final_amount": final_amount,
                "received_amount": received_amount,
                "outstanding_amount": outstanding_amount,
                "payment_status": payment_status,
                "currency": "USD",
            })

        return {
            "debtor": debtor,
            "invoices": invoices
        }

    except RecordNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        logger.exception(f"Error in get_customer_detail for client_id={client_id}: {str(e)}")
        raise HTTPException(status_code=500, detail="Failed to load customer details.")



@router.get("/aging/customers", response_model=List[AgingCustomerSummary],
    summary="AR Aging summary per customer based on INVOICE_DATE (with real client names from sales DB)"
)
def get_ar_aging_customers(
    search: Optional[str] = Query(None),
    date_str: Optional[str] = Query(None, description="Optional date for historical aging (YYYY-MM-DD)"),
    min_outstanding: float = Query(0.0, ge=0),
    sort: str = Query("total_outstanding:desc", regex="^(total_outstanding|customerName):(asc|desc)$"),
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    sales_db: Session = Depends(get_sales_db),
):
    """
    Get AR aging by customer, calculated from INVOICE_DATE.
    Aging buckets: 0-30, 31-60, 61-90, 90+ days from invoice date.
    """
    # Parse date parameter or use today
    if date_str:
        try:
            base_date = datetime.strptime(date_str, "%Y-%m-%d").date()
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid date format. Use YYYY-MM-DD")
    else:
        base_date = date.today()

    # Get all outstanding invoices
    invoices = db.query(
        ARInvoiceState.client_id,
        ARInvoiceState.invoice_date,
        ARInvoiceState.outstanding_amount
    ).filter(ARInvoiceState.outstanding_amount > 0).all()

    if not invoices:
        return []

    # Aggregate by client_id and calculate aging buckets
    customer_aging = {}
    for inv in invoices:
        client_id = inv.client_id
        invoice_date = inv.invoice_date if inv.invoice_date else base_date
        if isinstance(invoice_date, datetime):
            invoice_date = invoice_date.date()
        
        days_old = (base_date - invoice_date).days
        outstanding = float(inv.outstanding_amount)

        if client_id not in customer_aging:
            customer_aging[client_id] = {
                '0-30': 0.0,
                '31-60': 0.0,
                '61-90': 0.0,
                '90+': 0.0,
            }

        # Classify into bucket
        if days_old <= 30:
            customer_aging[client_id]['0-30'] += outstanding
        elif days_old <= 60:
            customer_aging[client_id]['31-60'] += outstanding
        elif days_old <= 90:
            customer_aging[client_id]['61-90'] += outstanding
        else:
            customer_aging[client_id]['90+'] += outstanding

    # Fetch customer names from sales DB
    client_ids = list(customer_aging.keys())
    customer_names = {}
    if client_ids:
        names_query = sales_db.query(
            SalesClientMaster.client_id,
            SalesClientMaster.client_name
        ).filter(SalesClientMaster.client_id.in_(client_ids)).all()
        customer_names = {row.client_id: row.client_name for row in names_query}

    # Build result list
    result = []
    for client_id, aging in customer_aging.items():
        total = aging['0-30'] + aging['31-60'] + aging['61-90'] + aging['90+']
        
        if total == 0:
            continue

        customer_name = customer_names.get(client_id, f"Customer {client_id}")

        # Apply search filter
        if search and search.lower() not in customer_name.lower():
            continue

        # Determine oldest bucket
        if aging['90+'] > 0:
            oldest = '90+'
        elif aging['61-90'] > 0:
            oldest = '61-90'
        elif aging['31-60'] > 0:
            oldest = '31-60'
        else:
            oldest = '0-30'

        result.append(AgingCustomerSummary(
            client_id=client_id,
            customerName=customer_name,
            amount_0_30=aging['0-30'],
            amount_31_60=aging['31-60'],
            amount_61_90=aging['61-90'],
            amount_90plus=aging['90+'],
            total_outstanding=total,
            open_invoice_count=1,  # Placeholder
            oldest_bucket=oldest,
            has_overdue=total > 0,
        ))

    # Sort
    reverse = sort.endswith(":desc")
    if sort.startswith("total_outstanding:"):
        result.sort(key=lambda x: x.total_outstanding, reverse=reverse)
    elif sort.startswith("customerName:"):
        result.sort(key=lambda x: x.customerName.lower(), reverse=reverse)

    # Apply offset and limit
    return result[offset:offset+limit]


@router.get("/aging/{client_id}/invoices", 
    summary="Get detailed invoices for a customer with invoice-date aging breakdown"
)
def get_ar_aging_invoices(
    client_id: int,
    date_str: Optional[str] = Query(None, description="Optional date for historical aging (YYYY-MM-DD)"),
    db: Session = Depends(get_db),
    sales_db: Session = Depends(get_sales_db),
):
    """
    Get all invoices for a customer with aging classification based on INVOICE_DATE.
    Returns customer info with aging_summary and list of invoices with individual aging buckets.
    """
    # Parse date parameter or use today
    if date_str:
        try:
            base_date = datetime.strptime(date_str, "%Y-%m-%d").date()
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid date format. Use YYYY-MM-DD")
    else:
        base_date = date.today()

    # Get customer info
    customer = sales_db.query(SalesClientMaster).filter(
        SalesClientMaster.client_id == client_id
    ).first()

    if not customer:
        raise HTTPException(status_code=404, detail=f"Customer {client_id} not found")

    # Get all outstanding invoices for this customer
    invoices = db.query(ARInvoiceState).filter(
        ARInvoiceState.client_id == client_id,
        ARInvoiceState.outstanding_amount > 0
    ).order_by(ARInvoiceState.invoice_date.desc()).all()

    if not invoices:
        return {
            "customer_info": {
                "client_id": client_id,
                "customer_name": customer.client_name,
                "currency": "INR",
                "invoice_count": 0,
                "aging_summary": {
                    "0-30": 0.0,
                    "31-60": 0.0,
                    "61-90": 0.0,
                    "91+": 0.0,
                    "total": 0.0
                }
            },
            "invoices": []
        }

    # Classify each invoice and calculate aging
    invoice_details = []
    aging_totals = {"0-30": 0.0, "31-60": 0.0, "61-90": 0.0, "91+": 0.0}

    for inv in invoices:
        invoice_date = inv.invoice_date if inv.invoice_date else base_date
        if isinstance(invoice_date, datetime):
            invoice_date = invoice_date.date()
        
        days_old = (base_date - invoice_date).days
        
        # Determine aging bucket
        if days_old <= 30:
            bucket = "0-30"
        elif days_old <= 60:
            bucket = "31-60"
        elif days_old <= 90:
            bucket = "61-90"
        else:
            bucket = "91+"

        outstanding = float(inv.outstanding_amount)
        aging_totals[bucket] += outstanding

        invoice_details.append({
            "invoice_state_id": inv.invoice_state_id,
            "invoice_number": inv.invoice_no,
            "invoice_date": inv.invoice_date.isoformat() if inv.invoice_date else None,
            "days_old": days_old,
            "outstanding_amount": outstanding,
            "aging_bucket": bucket,
            "currency": "INR"
        })

    # Calculate grand total
    total = sum(aging_totals.values())

    return {
        "customer_info": {
            "client_id": client_id,
            "customer_name": customer.client_name,
            "currency": "INR",
            "invoice_count": len(invoices),
            "aging_summary": {
                "0-30": aging_totals["0-30"],
                "31-60": aging_totals["31-60"],
                "61-90": aging_totals["61-90"],
                "91+": aging_totals["91+"],
                "total": total
            }
        },
        "invoices": invoice_details
    }

# Reject Receipt
@router.post("/receipts/{receipt_id}/reject")
def reject_receipt(
    receipt_id: int,
    payload: dict = Body(...),  # { "reason": "optional string" }
    db: Session = Depends(get_db),
    sales_db: Session = Depends(get_sales_db),
    current_user: str = "admin"  # ← real auth se replace karna
):
    """
    Reject a pending receipt (RECEIPT_CREATED).
    Sets status to RECEIPT_REVERSED and logs reason.
    """
    try:
        service = ARService(db, sales_db)
        
        reason = payload.get("reason", "No reason provided")
        
        receipt = service.reject_receipt(
            receipt_id=receipt_id,
            rejected_by=current_user,
            reason=reason
        )
        
        logger.info(f"Receipt {receipt.receipt_no} rejected by {current_user} - Reason: {reason}")
        
        return {
            "status": "rejected",
            "receipt_no": receipt.receipt_no,
            "message": f"Receipt rejected successfully. Reason: {reason}"
        }
    
    except StateTransitionError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except RecordNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        logger.exception(f"Error rejecting receipt {receipt_id}")
        raise HTTPException(status_code=500, detail="Internal server error")