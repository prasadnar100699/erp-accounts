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
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from sqlalchemy import text, bindparam
from datetime import date, timedelta
from decimal import Decimal
from typing import List, Optional
from app.api.deps import DBSession, CurrentUser, AccountantUser
from pydantic import BaseModel, Field
from app.models.bank_ledger_mapping import BankLedgerMapping
# ManualAdjustmentPayload model for /manual-adjust endpoint
class ManualAdjustmentPayload(BaseModel):
    client_id: int
    company_key: str
    invoice_state_id: int
    amount: Decimal
    from_type: str  # "ADVANCE" or "ON_ACCOUNT"
    remarks: Optional[str] = None
from app.models.bank_ledger_mapping import BankLedgerMapping
from app.db.session import get_db
from app.core.config import settings
from app.db.sales_db_session import get_sales_db
from app.db.purchase_db_session import get_purchase_db
from app.repositories.ar_repo import ARRepo
from app.schemas.ar.sales_invoice import SalesInvoiceCreate, SalesInvoiceResponse
from app.schemas.ar.customer import CustomerResponse
from app.services.ledger_service import LedgerService
from app.services.ar_service import ARService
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

logger = logging.getLogger(__name__)

# Router definition
router = APIRouter(prefix="/ar", tags=["Accounts Receivable"])

# Use `ReceiptCreateRequest` from `app.schemas.ar.receipt` for strict validation and contracts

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

        user_db = UserSessionLocal()
        try:
            query = text("""
                SELECT DISTINCT
                    blm.bank_id,
                    COALESCE(cbd.bank_name, CONCAT('Bank #', blm.bank_id)) AS bank_name,
                    cbd.swift_code AS swift_code,
                    blm.ledger_account_id,
                    coa.code AS ledger_code,
                    coa.name AS ledger_name
                FROM bank_ledger_mapping blm
                LEFT JOIN chart_of_accounts coa ON blm.ledger_account_id = coa.id
                LEFT JOIN alchem_user.company_bank_details cbd ON blm.bank_id = cbd.bank_key
                WHERE blm.is_default = 1
                ORDER BY bank_name
            """)

            result = db.execute(query).fetchall()

            return [
                {
                    "bank_id": int(row.bank_id),
                    "bank_name": row.bank_name,
                    "swift_code": row.swift_code,
                    "ledger_account_id": int(row.ledger_account_id),
                    "ledger_code": row.ledger_code,
                    "ledger_name": row.ledger_name,
                }
                for row in result
            ]

        finally:
            user_db.close()

    except Exception as e:
        logger.exception("Failed to load mapped banks")
        raise HTTPException(status_code=500, detail=f"Error loading mapped banks: {str(e)}")

# ========= RECEIPT MANAGEMENT ENDPOINTS ==========
# All receipt operations are designed to be immutable and auditable, following Tally Prime principles.
# ========== Receipt Creation, Confirmation, Reversal, and Allocation ==========

@router.post("/receive-payment", status_code=status.HTTP_201_CREATED)
def receive_payment(
    payload: dict = Body(...),
    db: Session = Depends(get_db),
    sales_db: Session = Depends(get_sales_db),
):
    """
    Record a customer payment (direct confirmation - no approval step).
    Follows Tally/SAP-style immutable rules.
    All operations in one transaction.
    """
    try:
        service = ARService(db, sales_db)
        result = service.receive_payment_direct(payload)
        return result
    except ValidationError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except RecordNotFoundError as rnfe:
        raise HTTPException(status_code=404, detail=str(rnfe))
    except Exception as e:
        logger.exception("Error in receive_payment endpoint")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")

@router.post("/receipts", status_code=status.HTTP_201_CREATED)
async def create_receipt(
    payload: dict = Body(...),
    db: Session = Depends(get_db),
    sales_db: Session = Depends(get_sales_db),
):
    """
    Record a customer payment with automatic GL posting.
    
    Payload fields:
    - client_id (required): Customer ID
    - receipt_date (required): YYYY-MM-DD format
    - receipt_amount (required): Positive decimal
    - receipt_mode (required): CASH, BANK_TRANSFER, CHEQUE, DD, UPI
    - bank_id (optional): Bank from which payment received (for bank_ledger_mapping)
    - payment_type: AGAINST_INVOICE (default), ON_ACCOUNT, ADVANCE
    - invoice_ids: List of invoice IDs for AGAINST_INVOICE
    - company_key: Defaults to 'ABC'
    - bank_reference, cheque_number, cheque_date, dd_number, upi_id, transaction_id: Mode-specific fields
    - remarks: Optional payment notes
    - created_by: User email/ID
    
    Returns:
    {
      "status": "confirmed",
      "receipt_id": <id>,
      "receipt_no": "<generated number>",
      "amount": <amount>,
      "allocated": <allocated to invoices>,
      "unallocated": <unallocated amount>,
      "message": "..."
    }
    """
    try:
        service = ARService(db, sales_db)
        # Use receive_payment_direct which includes:
        # - Bank-ledger mapping auto-resolution
        # - GL posting via EventPostingService
        # - Invoice allocation
        result = service.receive_payment_direct(payload)
        return result
    except ValidationError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except RecordNotFoundError as rnfe:
        raise HTTPException(status_code=404, detail=str(rnfe))
    except Exception as e:
        logger.exception("Error in create_receipt endpoint")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")

# --------------------------------------------------
# Additional endpoints for confirmation, reversal, allocation, retrieval, listing, payment status, aging, audit trail, and customer details follow the same pattern:
# - Call corresponding ARService method
# - Handle specific exceptions with appropriate HTTP status codes
# - Log important actions and errors for traceability
# ---------------------------------------------------


@router.post("/receipts/{receipt_id}/approve")
def approve_receipt(
    receipt_id: int,
    db: Session = Depends(get_db),
    sales_db: Session = Depends(get_sales_db),
    current_user: str = "admin"  # ← replace with real auth
):
    service = ARService(db, sales_db)
    receipt = service.approve_receipt(receipt_id, approved_by=current_user)
    return {"status": "approved", "receipt_no": receipt.receipt_no}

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
    current_user: AccountantUser,           # ← enforces ACCOUNTANT role
):
    if "ACCOUNTANT" not in current_user_roles:
        raise HTTPException(403, "Only ACCOUNTANT role can perform manual adjustments")

    service = ARService(db, sales_db)
    return service.manual_adjust_on_account_to_invoice(
        client_id=payload.client_id,
        company_key=payload.company_key,
        invoice_state_id=payload.invoice_state_id,
        adjust_amount=Decimal(str(payload.amount)),
        from_type=payload.from_type,
        remarks=payload.remarks,
        performed_by=current_user["username"]   # or current_user.username
    )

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


@router.get("/receipts", response_model=dict)
async def list_receipts(
    client_id: Optional[int] = Query(None, description="Filter by client ID"),
    status: Optional[str] = Query(None, description="Filter by status (RECEIPT_CREATED, RECEIPT_CONFIRMED, RECEIPT_REVERSED)"),
    date_from: Optional[date] = Query(None, description="Filter from date"),
    date_to: Optional[date] = Query(None, description="Filter to date"),
    skip: int = Query(0, ge=0, description="Pagination skip"),
    limit: int = Query(100, ge=1, le=1000, description="Pagination limit"),
    db: Session = Depends(get_db),
    sales_db: Session = Depends(get_sales_db)
):
    """
    List receipts with filters - includes allocated/unallocated/payment_type
    """
    try:
        service = ARService(db, sales_db)
        
        status_enum = None
        if status:
            try:
                status_enum = ReceiptStatus(status.upper())
            except ValueError:
                raise HTTPException(
                    status_code=400,
                    detail=f"Invalid status. Must be one of: RECEIPT_CREATED, RECEIPT_CONFIRMED, RECEIPT_REVERSED"
                )
        
        # Call the enhanced method (must exist in ar_service.py)
        receipts, total = service.list_receipts_enhanced(
            client_id=client_id,
            status=status_enum,
            date_from=date_from,
            date_to=date_to,
            skip=skip,
            limit=limit
        )
        
        return {
            "data": receipts,
            "total": total,
            "skip": skip,
            "limit": limit
        }
    
    except ValidationError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except RecordNotFoundError as rnfe:
        raise HTTPException(status_code=404, detail=str(rnfe))
    except Exception as e:
        logger.exception("Error listing receipts")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")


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


# ========== CUSTOMER & INVOICE ENDPOINTS ==========

@router.get("/customers", response_model=List[dict])
def list_ar_customers(
    skip: int = Query(0, ge=0, description="Pagination skip"),
    limit: int = Query(100, ge=1, le=500, description="Pagination limit"),
    search: Optional[str] = Query(None, description="Search by client name (partial match)"),
    sales_db: Session = Depends(get_sales_db),
    db: Session = Depends(get_db),
):
    """
    List all clients who have at least one APPROVED invoice,
    with current AR aggregates (outstanding, open invoices, overdue status).
    """
    try:
        # 1. Get list of clients with approved invoices
        base_sql = f"""
            SELECT DISTINCT 
                cm.client_id,
                cm.client_name,
                cm.credit_limit,
                cm.credit_period
            FROM {settings.SALES_DB_NAME}.client_master cm
            INNER JOIN {settings.SALES_DB_NAME}.sales_head sh 
                ON cm.client_id = sh.client_id
            WHERE sh.approval_status = 'APPROVED'
        """

        params = {}
        if search:
            base_sql += " AND cm.client_name LIKE :search"
            params["search"] = f"%{search}%"

        count_sql = text(f"SELECT COUNT(*) FROM ({base_sql}) AS sub")
        total = sales_db.execute(count_sql, params).scalar() or 0

        sql = text(base_sql + " ORDER BY cm.client_name ASC LIMIT :limit OFFSET :skip")
        params.update({"limit": limit, "skip": skip})

        client_rows = sales_db.execute(sql, params).fetchall()

        debtors = []
        client_ids = [row.client_id for row in client_rows]

        # 2. Fetch AR summary aggregates (from ar_debtor_account + fallback to real sums)
        # 2. Fetch AR summary aggregates + full safety net
        aggregates_map = {}

        # First try from ar_debtor_account
        if client_ids:
            agg_sql = text(f"""
                SELECT 
                    client_id,
                    COALESCE(total_debit, 0)          AS total_debit,
                    COALESCE(total_credit, 0)         AS total_credit,
                    COALESCE(outstanding_amount, 0)   AS total_outstanding,
                    COALESCE(unallocated_amount, 0)   AS unallocated_amount,
                    COALESCE(on_account_amount, 0)    AS on_account_amount,
                    COALESCE(advance_amount, 0)       AS advance_amount
                FROM {settings.MAIN_DB_NAME}.ar_debtor_account
                WHERE client_id IN :client_ids
            """).bindparams(bindparam("client_ids", expanding=True))

            agg_rows = db.execute(agg_sql, {"client_ids": tuple(client_ids)}).fetchall()

            for row in agg_rows:
                cid = int(row.client_id)
                aggregates_map[cid] = {
                    'total_debit': float(row.total_debit),
                    'total_credit': float(row.total_credit),
                    'total_outstanding': float(row.total_outstanding),
                    'unallocated_amount': float(row.unallocated_amount),
                    'on_account_amount': float(row.on_account_amount),
                    'advance_amount': float(row.advance_amount),
                }

        # Safety net: compute real values for ANY client missing or with zero outstanding
        all_client_ids = set(client_ids)
        needs_fallback = [
            cid for cid in all_client_ids
            if cid not in aggregates_map or aggregates_map[cid]['total_outstanding'] == 0
        ]

        if needs_fallback:
            real_sql = text(f"""
                SELECT 
                    client_id,
                    COALESCE(SUM(invoice_amount), 0)    AS total_debit,
                    COALESCE(SUM(received_amount), 0)   AS total_credit,
                    COALESCE(SUM(outstanding_amount), 0) AS total_outstanding,
                    COALESCE(SUM(CASE WHEN payment_status = 'PAID' THEN 0 ELSE outstanding_amount END), 0) AS unallocated_fallback
                FROM {settings.MAIN_DB_NAME}.ar_invoice_state
                WHERE client_id IN :client_ids
                GROUP BY client_id
            """).bindparams(bindparam("client_ids", expanding=True))

            real_rows = db.execute(real_sql, {"client_ids": tuple(needs_fallback)}).fetchall()

            for row in real_rows:
                cid = int(row.client_id)
                if cid not in aggregates_map:
                    aggregates_map[cid] = {}
                
                aggregates_map[cid].update({
                    'total_debit': float(row.total_debit),
                    'total_credit': float(row.total_credit),
                    'total_outstanding': float(row.total_outstanding),
                    # Optional: improve unallocated if needed
                    'unallocated_amount': aggregates_map[cid].get('unallocated_amount', 0) or float(row.unallocated_fallback or 0),
                })

        # 3. Fetch has_overdue from ar_invoice_state
        has_overdue_map = {}
        if client_ids:
            overdue_sql = text(f"""
                SELECT 
                    client_id,
                    MAX(CASE WHEN due_date < CURDATE() AND outstanding_amount > 0 THEN 1 ELSE 0 END) AS has_overdue
                FROM {settings.MAIN_DB_NAME}.ar_invoice_state
                WHERE client_id IN :client_ids
                GROUP BY client_id
            """).bindparams(bindparam("client_ids", expanding=True))

            overdue_rows = db.execute(overdue_sql, {"client_ids": tuple(client_ids)}).fetchall()
            for row in overdue_rows:
                has_overdue_map[int(row.client_id)] = bool(row.has_overdue)

        # 4. Build response
        # 4. Build response
        for row in client_rows:
            client_id = row.client_id
            ar = aggregates_map.get(client_id, {
                'total_debit': 0.0,
                'total_credit': 0.0,
                'total_outstanding': 0.0,
                'unallocated_amount': 0.0,
                'on_account_amount': 0.0,
                'advance_amount': 0.0,
            })
            has_overdue = has_overdue_map.get(client_id, False)

            debtors.append({
                "id": str(client_id),
                "name": row.client_name or "Unknown",
                "code": f"{client_id}".zfill(6),
                "creditLimit": safe_float(row.credit_limit),
                "totalOutstanding": ar['total_outstanding'],
                "openInvoices": 0,  # add real count later if needed
                "hasOverdue": has_overdue,
                "overdueStatus": "YES" if has_overdue else "NO",
                "currency": "USD",
                "debitTotal": ar['total_debit'],
                "creditTotal": ar['total_credit'],
                "unallocated_amount": ar['unallocated_amount'],
                "type": "Debtor",
            })

        return debtors

    except Exception as e:
        logger.exception("Error listing AR debtors")
        raise HTTPException(status_code=500, detail="Failed to load debtors")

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
    db: Session = Depends(get_db),
    sales_db: Session = Depends(get_sales_db)
):
    """
    Get detailed customer (debtor) information including:
    - Master info from sales DB (name, address, credit limit, etc.)
    - AR summary aggregates from ar_debtor_account
    - List of approved invoices with payment status and amounts
    """
    try:
        # ── 1. Fetch customer master from sales database ───────────────────────
        # Only use columns that actually exist in client_master
        cust_sql = text(f"""
            SELECT 
                cm.client_id,
                cm.client_name,
                '' AS phone,                    -- no phone column exists
                '' AS email,                    -- no email column exists
                cm.client_address AS address,
                cm.nif_no AS tax_number,
                CAST(COALESCE(cm.credit_limit, cm.credit_amount, '0') AS DECIMAL(18,2)) AS credit_limit,
                CAST(COALESCE(cm.credit_period, '30') AS SIGNED) AS credit_days,
                COALESCE(cm.client_type, 'General') AS type,
                'USD' AS currency
            FROM {settings.SALES_DB_NAME}.client_master cm
            WHERE cm.client_id = :client_id
        """)

        cust_row = sales_db.execute(cust_sql, {"client_id": client_id}).fetchone()
        if not cust_row:
            raise RecordNotFoundError(f"Customer {client_id} not found in sales master")

        # Build debtor object with safe defaults
        debtor = {
            "id": str(cust_row.client_id),
            "name": cust_row.client_name or "Unknown",
            "customer_code": f"{cust_row.client_id}".zfill(6),  # generated fallback
            "address": cust_row.address or "Not available",
            "phone": cust_row.phone or "Not available",
            "email": cust_row.email or "Not available",
            "tax_number": cust_row.tax_number or "",
            "credit_limit": float(cust_row.credit_limit),
            "credit_days": int(cust_row.credit_days),
            "type": cust_row.type,
            "currency": cust_row.currency,
            # AR aggregates - will be filled from ar_debtor_account
            "outstanding": 0.0,
            "debitTotal": 0.0,
            "creditTotal": 0.0,
            "advance_amount": 0.0,
            "on_account_amount": 0.0,
            "unallocated_amount": 0.0,
            "lastPaymentDate": None,
        }

        # ── 2. Fetch AR aggregates (single source of truth) ────────────────────
        deb_sql = text(f"""
            SELECT 
                total_debit,
                total_credit,
                outstanding_amount,
                advance_amount,
                on_account_amount,
                unallocated_amount,
                last_payment_date
            FROM {settings.MAIN_DB_NAME}.ar_debtor_account
            WHERE client_id = :client_id
            LIMIT 1
        """)

        deb_row = db.execute(deb_sql, {"client_id": client_id}).fetchone()

        if deb_row:
            debtor.update({
                "debitTotal": float(deb_row.total_debit or 0),
                "creditTotal": float(deb_row.total_credit or 0),
                "advance_amount": float(deb_row.advance_amount or 0),
                "on_account_amount": float(deb_row.on_account_amount or 0),
                "unallocated_amount": float(deb_row.unallocated_amount or 0),
                "lastPaymentDate": (
                    deb_row.last_payment_date.isoformat() 
                    if deb_row.last_payment_date else None
                ),
            })

        # Safety net: use real invoice sum for outstanding (prevents wrong cards)
        real_outstanding_sql = text(f"""
            SELECT COALESCE(SUM(outstanding_amount), 0) AS real_out
            FROM {settings.MAIN_DB_NAME}.ar_invoice_state
            WHERE client_id = :client_id
        """)
        real_out = float(db.execute(real_outstanding_sql, {"client_id": client_id}).scalar() or 0.0)

        # Compare safely (both as float)
        deb_out = float(deb_row.outstanding_amount or 0) if deb_row else 0.0

        if abs(deb_out - real_out) > 0.01:
            logger.warning(
                f"Outstanding mismatch for client {client_id}: "
                f"debtor_account = {deb_out:.2f}, "
                f"real invoice sum = {real_out:.2f}"
            )

        # Always trust the invoice-level sum for the UI response
        debtor["outstanding"] = real_out

        # ── 3. Fetch approved invoices with received amount ────────────────────
        invoices_sql = text(f"""
            SELECT 
                sh.sales_inv_id AS id,
                sh.sales_inv_no,
                sh.invoice_date,
                ais.due_date AS due_date,
                sh.final_amount,
                sh.final_total,
                sh.approval_status,
                COALESCE(ais.outstanding_amount, sh.final_amount) AS outstanding_amount,
                COALESCE(
                    ais.received_amount, 
                    sh.final_amount - COALESCE(ais.outstanding_amount, sh.final_amount), 
                    0
                ) AS received_amount,
                CASE 
                    WHEN COALESCE(ais.outstanding_amount, sh.final_amount) = 0 THEN 'PAID'
                    WHEN COALESCE(ais.outstanding_amount, sh.final_amount) = sh.final_amount THEN 'UNPAID'
                    ELSE 'PARTIALLY_PAID'
                END AS payment_status,
                (ais.due_date < CURDATE() AND COALESCE(ais.outstanding_amount, sh.final_amount) > 0) AS is_overdue,
                'USD' AS currency
            FROM {settings.SALES_DB_NAME}.sales_head sh
            LEFT JOIN {settings.SALES_DB_NAME}.client_master cm ON sh.client_id = cm.client_id
            LEFT JOIN {settings.MAIN_DB_NAME}.ar_invoice_state ais 
                ON ais.source_invoice_id = sh.sales_inv_id
            WHERE sh.client_id = :client_id
            AND sh.approval_status = 'APPROVED'
            ORDER BY sh.invoice_date DESC
        """)

        invoice_rows = sales_db.execute(invoices_sql, {"client_id": client_id}).fetchall()

        invoices = []
        for row in invoice_rows:
            invoices.append({
                "id": str(row.id),
                "sales_inv_no": row.sales_inv_no or "—",
                "invoice_date": row.invoice_date.isoformat() if row.invoice_date else None,
                "due_date": row.due_date.isoformat() if row.due_date else None,
                "final_amount": float(row.final_amount or 0),
                "final_total": float(row.final_total or 0),
                "received_amount": float(row.received_amount or 0),
                "outstanding_amount": float(row.outstanding_amount or 0),
                "payment_status": row.payment_status,
                "is_overdue": bool(row.is_overdue),
                "currency": row.currency,
            })

        return {
            "debtor": debtor,
            "invoices": invoices
        }

    except RecordNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))

    except Exception as e:
        logger.exception(f"Error fetching customer detail for client_id={client_id}: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail="Failed to load customer details. Please check server logs."
        )