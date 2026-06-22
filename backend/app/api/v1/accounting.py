# app/api/v1/accounting.py
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from sqlalchemy import func
from datetime import datetime, timedelta
from decimal import Decimal
from typing import List, Optional
import re
import logging
from app.api.deps import get_db
from app.models.accounting.chart_of_accounts import ChartOfAccount
from app.models.accounting.general_ledger import GeneralLedgerEntry
from app.schemas.accounting.chart_of_accounts import COACreate, COAUpdate
from app.schemas.accounting.general_ledger import GeneralLedgerResponse
from app.services.ledger_service import fetch_general_ledger
from sqlalchemy.orm import joinedload
from app.models.accounting import AccountingEvent, AccountingEventMappingLine

router = APIRouter(prefix="/accounting", tags=["Accounting"])
logger = logging.getLogger(__name__)

# --------------------------------------------------------------------------
# Helpers
# --------------------------------------------------------------------------
def account_has_postings(account_id: int, db: Session) -> bool:
    """Check if account has any posted ledger entries."""
    return (
        db.query(func.count(GeneralLedgerEntry.id))
        .filter(GeneralLedgerEntry.account_id == account_id)
        .scalar()
        > 0
    )
def get_account_balance(account_id: int, db: Session) -> Decimal:
    """Calculate current balance (debit - credit)."""
    result = (
        db.query(func.sum(GeneralLedgerEntry.debit - GeneralLedgerEntry.credit))
        .filter(GeneralLedgerEntry.account_id == account_id)
        .scalar()
    )
    return result or Decimal("0")
def would_create_cycle(account_id: int, new_parent_id: Optional[int], db: Session) -> bool:
    """Detect if changing parent would create a cycle."""
    if new_parent_id is None:
        return False
    current_id = new_parent_id
    visited = set()
    while current_id is not None:
        if current_id == account_id:
            return True
        if current_id in visited:
            break
        visited.add(current_id)
        parent = db.query(ChartOfAccount).filter(ChartOfAccount.id == current_id).first()
        current_id = parent.parent_id if parent else None
    return False
def infer_account_type_from_code(code: str) -> str:
    """Infer account type from root code range (1000-based system)."""
    root_code = code.split('-')[0]
    try:
        num = int(root_code.strip())
        if 1000 <= num < 2000:
            return "Asset"
        if 2000 <= num < 3000:
            return "Liability"
        if 3000 <= num < 4000:
            return "Equity"
        if 4000 <= num < 5000:
            return "Income"
        if 5000 <= num < 6000:
            return "Expense"
        return "Asset" # fallback
    except (ValueError, TypeError):
        return "Asset" # safe default

def calculate_next_code(parent_id: Optional[int], db: Session) -> str:
    if parent_id is None:
        # Root level: 1000, 2000, 3000...
        roots = db.query(ChartOfAccount).filter(ChartOfAccount.parent_id.is_(None)).all()
        max_num = 0
        for acc in roots:
            try:
                num = int(acc.code.strip())
                max_num = max(max_num, num)
            except:
                continue
        next_num = ((max_num // 1000) + 1) * 1000 or 1000
        return f"{next_num:04d}"

    # Child level
    parent = db.query(ChartOfAccount).get(parent_id)
    if not parent:
        raise HTTPException(404, "Parent not found")

    # Find the last child under this parent (ordered by code DESC)
    last_child = (
        db.query(ChartOfAccount)
        .filter(ChartOfAccount.parent_id == parent_id)
        .order_by(ChartOfAccount.code.desc())
        .first()
    )

    if not last_child:
        # First child under this parent → append -01
        return f"{parent.code}-01"

    # Extract suffix from last child (e.g. 1110-05 → 05)
    try:
        if '-' in last_child.code:
            prefix, suffix = last_child.code.rsplit('-', 1)
            if suffix.isdigit():
                next_num = int(suffix) + 1
                return f"{prefix}-{next_num:02d}"
        # Fallback if format is broken
        return f"{parent.code}-{len(db.query(ChartOfAccount).filter(ChartOfAccount.parent_id == parent_id).all()) + 1:02d}"
    except Exception as e:
        raise HTTPException(500, f"Failed to generate child code: {str(e)}")
# --------------------------------------------------------------------------
# Endpoints - Chart of Accounts
# --------------------------------------------------------------------------
@router.get("/coa/tree", response_model=List[dict])
def get_chart_of_accounts_tree(db: Session = Depends(get_db)):
    """Return full nested tree of Chart of Accounts."""
    accounts = db.query(ChartOfAccount).order_by(ChartOfAccount.code).all()
    # Convert to plain dicts to avoid session issues in recursion
    account_data = [
        {
            "id": a.id,
            "code": a.code,
            "name": a.name,
            "description": a.description,
            "account_type": a.account_type,
            "is_group": a.is_group,
            "currency": a.currency,
            "is_active": a.is_active,
            "is_locked": a.is_locked,
            "parent_id": a.parent_id,
        }
        for a in accounts
    ]
    def build_tree(nodes: List[dict], parent_id=None) -> List[dict]:
        tree = []
        for node in nodes:
            if node["parent_id"] == parent_id:
                children = build_tree(nodes, node["id"])
                if children:
                    node["children"] = children
                tree.append(node)
        return sorted(tree, key=lambda x: x["code"])
    return build_tree(account_data)
@router.get("/coa/next-code")
def get_next_code(parent_id: Optional[int] = Query(None), db: Session = Depends(get_db)):
    """Calculate next available code based on parent (root or child)."""
    return {"nextCode": calculate_next_code(parent_id, db)}
@router.post("/coa", response_model=dict)
def create_account(account: COACreate, db: Session = Depends(get_db)):
    """Create new account (root class, group or posting)."""
    # Auto-generate code if not provided
    if account.code is None:
        account.code = calculate_next_code(account.parent_id, db)
    # Unique code check
    if db.query(ChartOfAccount).filter(ChartOfAccount.code == account.code).first():
        raise HTTPException(400, "Account code already exists")
    # Root accounts must be groups
    if account.parent_id is None:
        if not account.is_group:
            raise HTTPException(400, "Account Classes (root) must be group accounts")
        # Override type based on code range
        account.account_type = infer_account_type_from_code(account.code)
        account.currency = None # Root classes never have currency
    # Child account validations
    if account.parent_id is not None:
        parent = db.query(ChartOfAccount).get(account.parent_id)
        if not parent:
            raise HTTPException(404, "Parent account not found")
        if not parent.is_group:
            raise HTTPException(400, "Cannot add child to a posting (leaf) account")
        if account.account_type != parent.account_type:
            raise HTTPException(400, "Child account type must match parent")
    # Currency restrictions (permanent fix)
    if account.currency is not None and account.currency != "INR":
        # Only non-INR (foreign) currencies are restricted
        if account.is_group:
            raise HTTPException(400, "Group accounts cannot have foreign currency")
        if account.account_type not in ["Asset", "Liability"]:
            raise HTTPException(
                400,
                f"Only Asset/Liability accounts can have foreign currency ({account.currency}). "
                "Use 'INR' for Income/Expense/Equity accounts."
            )
    # Cycle prevention in hierarchy
    if would_create_cycle(0, account.parent_id, db):  # 0 as dummy for new
        raise HTTPException(400, "Selected parent would create a cycle")
    new_account = ChartOfAccount(**account.dict(exclude_unset=True))
    db.add(new_account)
    db.commit()
    db.refresh(new_account)
    return new_account.to_dict(include_children=False)
@router.patch("/coa/{account_id}", response_model=dict)
def update_account(account_id: int, updates: COAUpdate, db: Session = Depends(get_db)):
    """Update existing account with strict business rules."""
    account = db.query(ChartOfAccount).filter(ChartOfAccount.id == account_id).first()
    if not account:
        raise HTTPException(404, "Account not found")
    if account.is_locked:
        raise HTTPException(400, "Cannot modify locked account")
    if not account.is_active:
        raise HTTPException(400, "Cannot modify inactive account")
    update_data = updates.dict(exclude_unset=True)
    has_postings = account_has_postings(account_id, db)
    # Immutable fields after postings
    if "account_type" in update_data and update_data["account_type"] != account.account_type:
        if has_postings:
            raise HTTPException(400, "Cannot change account type after postings exist")
    if "currency" in update_data and update_data["currency"] != account.currency:
        if has_postings:
            raise HTTPException(400, "Cannot change currency after postings exist")
    # Parent change restrictions
    if "parent_id" in update_data and update_data["parent_id"] != account.parent_id:
        if has_postings:
            raise HTTPException(400, "Cannot move account after postings exist")
        new_parent_id = update_data["parent_id"]
        if new_parent_id is not None:
            new_parent = db.query(ChartOfAccount).get(new_parent_id)
            if not new_parent or not new_parent.is_group:
                raise HTTPException(400, "New parent must be a group account")
            if new_parent.account_type != account.account_type:
                raise HTTPException(400, "New parent must have same account type")
        if would_create_cycle(account_id, new_parent_id, db):
            raise HTTPException(400, "Cannot move: would create cyclic relationship")
    # Prevent converting leaf → group if used
    if "is_group" in update_data and update_data["is_group"] != account.is_group:
        if update_data["is_group"] and has_postings: # leaf → group
            raise HTTPException(400, "Cannot convert posting account to group after entries exist")
    # Currency rules on update
    if "currency" in update_data and update_data["currency"] is not None:
        if account.is_group:
            raise HTTPException(400, "Group accounts cannot have specific currency")
        if account.account_type not in ["Asset", "Liability"]:
            raise HTTPException(400, "Only Asset/Liability accounts can have foreign currency")
    # Code uniqueness
    if "code" in update_data and update_data["code"] != account.code:
        if db.query(ChartOfAccount).filter(
            ChartOfAccount.code == update_data["code"],
            ChartOfAccount.id != account_id,
        ).first():
            raise HTTPException(400, "Account code already exists")
    # Apply updates
    for key, value in update_data.items():
        setattr(account, key, value)
    db.commit()
    db.refresh(account)
    return account.to_dict(include_children=False)
# --------------------------------------------------------------------------
# Other COA Actions
# --------------------------------------------------------------------------
@router.post("/coa/{account_id}/toggle-active")
def toggle_active(account_id: int, db: Session = Depends(get_db)):
    """Toggle account active/inactive status with balance check."""
    account = db.query(ChartOfAccount).filter(ChartOfAccount.id == account_id).first()
    if not account:
        raise HTTPException(404, "Account not found")
    if account.is_locked:
        raise HTTPException(400, "Cannot modify locked account")
    if account.is_active: # going to be deactivated
        balance = get_account_balance(account_id, db)
        if balance != Decimal("0"):
            raise HTTPException(400, "Cannot deactivate account with non-zero balance")
    account.is_active = not account.is_active
    db.commit()
    return {"is_active": account.is_active}
@router.post("/coa/{account_id}/lock")
def lock_account(account_id: int, db: Session = Depends(get_db)):
    """Lock account to prevent future modifications."""
    account = db.query(ChartOfAccount).filter(ChartOfAccount.id == account_id).first()
    if not account:
        raise HTTPException(404, "Account not found")
    if account.is_locked:
        raise HTTPException(400, "Account already locked")
    account.is_locked = True
    db.commit()
    return {"is_locked": True}
@router.post("/coa/reorder")
def reorder_accounts(reorder_data: List[dict], db: Session = Depends(get_db)):
    """Bulk update parent_id (and potentially order) for drag & drop."""
    for item in reorder_data:
        account = db.query(ChartOfAccount).filter(ChartOfAccount.id == item["id"]).first()
        if account:
            account.parent_id = item.get("parent_id")
            # If you later add sort_order column:
            # account.sort_order = item.get("order")
    db.commit()
    return {"status": "reordered"}
# --------------------------------------------------------------------------
# General Ledger View
# --------------------------------------------------------------------------
@router.get(
    "/general-ledger/{account_id}",
    response_model=GeneralLedgerResponse
)
def get_general_ledger_view(
    account_id: int,
    start_date: Optional[datetime] = Query(None),
    end_date: Optional[datetime] = Query(None),
    period: str = Query("current_fiscal", description="Options: current_fiscal, last_30, last_quarter, custom"),
    db: Session = Depends(get_db),
):
    try:
        print(f"Fetching ledger for account_id={account_id}, period={period}")  # ← log

        fiscal_year_start = datetime(2025, 4, 1)  # Make sure this matches your FY

        if period == "last_30":
            start_date = datetime.now() - timedelta(days=30)
        elif period == "last_quarter":
            start_date = datetime.now() - timedelta(days=90)

        data = fetch_general_ledger(
            db=db,
            account_id=account_id,
            start_date=start_date,
            end_date=end_date,
            fiscal_year_start=fiscal_year_start if period == "current_fiscal" else None,
        )

        print(f"Ledger data fetched successfully: {len(data['entries']) if data and 'entries' in data else 'no entries'} entries")
        return data

    except HTTPException:
        # Let explicit HTTP errors (404, 400, etc.) propagate
        raise
    except Exception as e:
        import traceback
        print("Error in get_general_ledger_view:")
        traceback.print_exc()
        raise HTTPException(
            status_code=500,
            detail=f"Internal server error: {str(e)}"   # ← more helpful during dev
        )


# ────────────────────────────────────────────────────────────────────────────
# JOURNAL ENTRIES RETRIEVAL
# ────────────────────────────────────────────────────────────────────────────

@router.get("/journals", response_model=dict)
def get_journals(
    limit: int = Query(100, ge=1, le=1000),
    offset: int = Query(0, ge=0),
    is_posted: bool = Query(None),
    is_system_generated: bool = Query(None),
    reference_type: str = Query(None),
    db: Session = Depends(get_db),
):
    """
    Get list of all journal entries with optional filtering.
    
    Query parameters:
    - limit: Number of results (default 100)
    - offset: Skip N results (default 0)
    - is_posted: Filter by posted status
    - is_system_generated: Filter by system/manual journals
    - reference_type: Filter by transaction type (SALES_INVOICE, PURCHASE_INVOICE, etc.)
    """
    try:
        from app.models.accounting import JournalEntry
        
        query = db.query(JournalEntry)
        
        # Apply filters
        if is_posted is not None:
            query = query.filter(JournalEntry.is_posted == is_posted)
        if is_system_generated is not None:
            query = query.filter(JournalEntry.is_system_generated == is_system_generated)
        if reference_type:
            query = query.filter(JournalEntry.reference_type == reference_type)
        
        # Count total
        total = query.count()
        
        # Order by date descending and paginate
        journals = query.order_by(JournalEntry.date.desc()).offset(offset).limit(limit).all()
        
        # Format response
        data = [
            {
                "id": j.id,
                "date": j.date.isoformat(),
                "description": j.description,
                "reference_type": j.reference_type,
                "reference_id": j.reference_id,
                "is_posted": j.is_posted,
                "is_system_generated": j.is_system_generated,
                "posted_at": j.posted_at.isoformat() if j.posted_at else None,
                "posted_by": j.posted_by,
            }
            for j in journals
        ]
        
        return {
            "data": data,
            "total": total,
            "limit": limit,
            "offset": offset
        }
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/journals/{journal_id}", response_model=dict)
def get_journal_detail(
    journal_id: int,
    db: Session = Depends(get_db),
):
    """
    Get full details of a journal entry including all lines.
    """
    try:
        from app.models.accounting import JournalEntry, JournalLine
        
        journal = db.query(JournalEntry).filter_by(id=journal_id).first()
        if not journal:
            raise HTTPException(404, f"Journal {journal_id} not found")
        
        return {
            "id": journal.id,
            "date": journal.date.isoformat(),
            "description": journal.description,
            "reference_type": journal.reference_type,
            "reference_id": journal.reference_id,
            "is_posted": journal.is_posted,
            "is_system_generated": journal.is_system_generated,
            "posted_at": journal.posted_at.isoformat() if journal.posted_at else None,
            "posted_by": journal.posted_by,
            "lines": [
                {
                    "id": line.id,
                    "account_id": line.account_id,
                    "account_code": line.account.code if line.account else None,
                    "account_name": line.account.name if line.account else None,
                    "debit": float(line.debit),
                    "credit": float(line.credit),
                    "description": line.line_description,
                }
                for line in journal.lines
            ]
        }
        
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ────────────────────────────────────────────────────────────────────────────
# AUTOMATIC JOURNAL CREATION FROM EVENTS
# ────────────────────────────────────────────────────────────────────────────
# These endpoints receive events from external services (Sales, Purchase, AR, AP, etc.)
# and automatically create + post journal entries to the general ledger.
# ────────────────────────────────────────────────────────────────────────────

from app.services.accounting.journal_service import JournalService
from app.schemas.accounting.events import (
    SalesInvoiceEventRequest,
    PurchaseInvoiceEventRequest,
    CustomerPaymentEventRequest,
    SupplierPaymentEventRequest,
    ExpenseEventRequest,
    JournalCreationResponse,
)


@router.post("/events/sales-invoice", response_model=JournalCreationResponse, status_code=201)
def receive_sales_invoice_event(
    event: SalesInvoiceEventRequest,
    db: Session = Depends(get_db)
):
    """
    Receive sales invoice event and auto-create journal.
    
    Automatically creates:
    - Dr Accounts Receivable (AR)
    - Cr Sales Revenue
    - Cr Output Tax (if applicable)
    
    Then posts the journal to the general ledger.
    """
    try:
        service = JournalService(db)
        result = service.create_sales_invoice_journal(
            invoice_id=event.invoice_id,
            invoice_no=event.invoice_no,
            invoice_date=event.invoice_date,
            client_name=event.client_name,
            invoice_amount=event.invoice_amount,
            tax_amount=event.tax_amount,
            ar_account_id=event.ar_account_id,
            revenue_account_id=event.revenue_account_id,
            tax_account_id=event.tax_account_id,
            auto_post=event.auto_post
        )
        return JournalCreationResponse(**result)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/events/purchase-invoice", response_model=JournalCreationResponse, status_code=201)
def receive_purchase_invoice_event(
    event: PurchaseInvoiceEventRequest,
    db: Session = Depends(get_db)
):
    """
    Receive purchase invoice event and auto-create journal.
    
    Automatically creates:
    - Dr Inventory/Expense
    - Dr Input Tax (if applicable)
    - Cr Accounts Payable (AP)
    
    Then posts the journal to the general ledger.
    """
    try:
        service = JournalService(db)
        result = service.create_purchase_invoice_journal(
            purchase_id=event.purchase_id,
            purchase_no=event.purchase_no,
            purchase_date=event.purchase_date,
            supplier_name=event.supplier_name,
            purchase_amount=event.purchase_amount,
            tax_amount=event.tax_amount,
            expense_account_id=event.expense_account_id,
            ap_account_id=event.ap_account_id,
            tax_account_id=event.tax_account_id,
            auto_post=event.auto_post
        )
        return JournalCreationResponse(**result)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/events/customer-payment", response_model=JournalCreationResponse, status_code=201)
def receive_customer_payment_event(
    event: CustomerPaymentEventRequest,
    db: Session = Depends(get_db)
):
    """
    Receive customer payment event and auto-create journal.
    
    Automatically creates:
    - Dr Cash/Bank
    - Cr Accounts Receivable (AR)
    
    Then posts the journal to the general ledger.
    """
    try:
        service = JournalService(db)
        result = service.create_customer_payment_journal(
            payment_id=event.payment_id,
            receipt_no=event.receipt_no,
            payment_date=event.payment_date,
            client_name=event.client_name,
            payment_amount=event.payment_amount,
            payment_mode=event.payment_mode.value,
            bank_account_id=event.bank_account_id,
            ar_account_id=event.ar_account_id,
            auto_post=event.auto_post
        )
        return JournalCreationResponse(**result)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/events/supplier-payment", response_model=JournalCreationResponse, status_code=201)
def receive_supplier_payment_event(
    event: SupplierPaymentEventRequest,
    db: Session = Depends(get_db)
):
    """
    Receive supplier payment event and auto-create journal.
    
    Automatically creates:
    - Dr Accounts Payable (AP)
    - Cr Bank/Cash
    
    Then posts the journal to the general ledger.
    """
    try:
        service = JournalService(db)
        result = service.create_supplier_payment_journal(
            payment_id=event.payment_id,
            payment_no=event.payment_no,
            payment_date=event.payment_date,
            supplier_name=event.supplier_name,
            payment_amount=event.payment_amount,
            payment_mode=event.payment_mode.value,
            bank_account_id=event.bank_account_id,
            ap_account_id=event.ap_account_id,
            auto_post=event.auto_post
        )
        return JournalCreationResponse(**result)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/events/expense", response_model=JournalCreationResponse, status_code=201)
def receive_expense_event(
    event: ExpenseEventRequest,
    db: Session = Depends(get_db)
):
    """
    Receive expense event and auto-create journal.
    
    Automatically creates:
    - Dr Expense
    - Cr Bank/Cash
    
    Then posts the journal to the general ledger.
    """
    try:
        service = JournalService(db)
        result = service.create_expense_journal(
            expense_id=event.expense_id,
            expense_no=event.expense_no,
            expense_date=event.expense_date,
            description=event.description,
            expense_amount=event.expense_amount,
            expense_account_id=event.expense_account_id,
            bank_account_id=event.bank_account_id,
            auto_post=event.auto_post
        )
        return JournalCreationResponse(**result)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


# --------------------------------------------------------------------------
# Accounting Event Mapping Endpoints
# --------------------------------------------------------------------------

from app.models.accounting import AccountingEventMapping
from app.schemas.accounting.event_mapping import (
    AccountingEventMappingCreate,
    AccountingEventMappingUpdate,
    AccountingEventMappingResponse,
    AccountingEventMappingDetailedResponse,
    EventMappingListResponse,
    PaymentModeLedgerCreate,
    PaymentModeLedgerResponse,
)
from app.schemas.accounting.payment_mode import PaymentModeCreate


@router.get("/event-mappings", response_model=EventMappingListResponse)
def get_event_mappings(
    page: int = Query(1, ge=1),
    page_size: int = Query(10, ge=1, le=100),
    event_type: Optional[str] = Query(None),
    is_active: Optional[bool] = Query(None),
    db: Session = Depends(get_db)
):
    """
    Get list of accounting event mappings with filtering and pagination.
    
    Query Parameters:
    - page: Page number (1-indexed)
    - page_size: Items per page
    - event_type: Filter by event type (optional)
    - is_active: Filter by active status (optional)
    """
    query = db.query(AccountingEventMapping)
    
    if event_type:
        query = query.filter(AccountingEventMapping.event_type.ilike(f"%{event_type}%"))
    
    if is_active is not None:
        query = query.filter(AccountingEventMapping.is_active == is_active)
    
    # Get total count before pagination
    total = query.count()
    
    # Apply pagination
    mappings = query.offset((page - 1) * page_size).limit(page_size).all()
    
    return EventMappingListResponse(
        total=total,
        page=page,
        page_size=page_size,
        data=[AccountingEventMappingResponse.from_orm(m) for m in mappings]
    )


@router.get("/event-mappings/{mapping_id}", response_model=AccountingEventMappingDetailedResponse)
def get_event_mapping(
    mapping_id: int,
    db: Session = Depends(get_db)
):
    """Get a specific event mapping with account details."""
    mapping = db.query(AccountingEventMapping).filter(
        AccountingEventMapping.id == mapping_id
    ).first()
    
    if not mapping:
        raise HTTPException(status_code=404, detail="Event mapping not found")
    
    # Build detailed response with account information
    return AccountingEventMappingDetailedResponse(
        id=mapping.id,
        event_type=mapping.event_type,
        debit_account_id=mapping.debit_account_id,
        credit_account_id=mapping.credit_account_id,
        tertiary_account_id=mapping.tertiary_account_id,
        description=mapping.description,
        is_active=mapping.is_active,
        created_at=mapping.created_at,
        updated_at=mapping.updated_at,
        created_by=mapping.created_by,
        updated_by=mapping.updated_by,
        debit_account=mapping.debit_account.to_dict() if mapping.debit_account else None,
        credit_account=mapping.credit_account.to_dict() if mapping.credit_account else None,
        tertiary_account=mapping.tertiary_account.to_dict() if mapping.tertiary_account else None,
    )


@router.post("/event-mappings", response_model=AccountingEventMappingResponse, status_code=201)
def create_event_mapping(
    mapping: AccountingEventMappingCreate,
    db: Session = Depends(get_db)
):
    """
    Create a new accounting event mapping.
    
    Maps a business event type (e.g., SALES_INVOICE) to its ledger accounts.
    This eliminates hardcoded account codes from application logic.
    """
    # Check if mapping already exists for this event type
    existing = db.query(AccountingEventMapping).filter(
        AccountingEventMapping.event_type == mapping.event_type.upper()
    ).first()
    
    if existing:
        raise HTTPException(
            status_code=409,
            detail=f"Mapping already exists for event type: {mapping.event_type}"
        )
    
    # Verify all account IDs exist
    for account_id in [mapping.debit_account_id, mapping.credit_account_id, mapping.tertiary_account_id]:
        if account_id:
            account = db.query(ChartOfAccount).filter(ChartOfAccount.id == account_id).first()
            if not account:
                raise HTTPException(
                    status_code=400,
                    detail=f"Account with ID {account_id} not found"
                )
    
    # Create new mapping
    new_mapping = AccountingEventMapping(
        event_type=mapping.event_type.upper(),
        debit_account_id=mapping.debit_account_id,
        credit_account_id=mapping.credit_account_id,
        tertiary_account_id=mapping.tertiary_account_id,
        description=mapping.description,
        is_active=mapping.is_active,
    )
    
    db.add(new_mapping)
    db.commit()
    db.refresh(new_mapping)
    
    return AccountingEventMappingResponse.from_orm(new_mapping)


@router.put("/event-mappings/{mapping_id}", response_model=AccountingEventMappingResponse)
def update_event_mapping(
    mapping_id: int,
    updates: AccountingEventMappingUpdate,
    db: Session = Depends(get_db)
):
    """Update an existing event mapping."""
    mapping = db.query(AccountingEventMapping).filter(
        AccountingEventMapping.id == mapping_id
    ).first()
    
    if not mapping:
        raise HTTPException(status_code=404, detail="Event mapping not found")
    
    # Verify new account IDs if provided
    update_data = updates.dict(exclude_unset=True)
    for field in ["debit_account_id", "credit_account_id", "tertiary_account_id"]:
        if field in update_data and update_data[field]:
            account = db.query(ChartOfAccount).filter(
                ChartOfAccount.id == update_data[field]
            ).first()
            if not account:
                raise HTTPException(
                    status_code=400,
                    detail=f"Account with ID {update_data[field]} not found"
                )
    
    # Update fields
    for field, value in update_data.items():
        setattr(mapping, field, value)
    
    mapping.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(mapping)
    
    return AccountingEventMappingResponse.from_orm(mapping)


@router.delete("/event-mappings/{mapping_id}", status_code=204)
def delete_event_mapping(
    mapping_id: int,
    db: Session = Depends(get_db)
):
    """Delete an event mapping."""
    mapping = db.query(AccountingEventMapping).filter(
        AccountingEventMapping.id == mapping_id
    ).first()
    
    if not mapping:
        raise HTTPException(status_code=404, detail="Event mapping not found")
    
    db.delete(mapping)
    db.commit()


# --------------------------------------------------------------------------
# Payment Mode Ledger Mapping Endpoints
# --------------------------------------------------------------------------

from app.models.accounting.payment_mode import PaymentMode
from app.core.exceptions import ValidationError, RecordNotFoundError


@router.get("/payment-modes", response_model=list[PaymentModeLedgerResponse])
def get_payment_modes(
    db: Session = Depends(get_db)
):
    """
    Get all payment modes with their ledger account mappings.
    
    Returns:
        List of all payment modes including ledger account details if mapped
    """
    try:
        modes = db.query(PaymentMode).all()
        logger.info(f"Retrieved {len(modes)} payment modes")
        return [PaymentModeLedgerResponse.from_orm(m) for m in modes]
    except Exception as e:
        logger.error(f"Error fetching payment modes: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to fetch payment modes: {str(e)}")


@router.post("/payment-modes", response_model=PaymentModeLedgerResponse, status_code=201)
def create_payment_mode(
    payload: PaymentModeCreate,
    db: Session = Depends(get_db)
):
    """
    Create a new payment mode with optional ledger account mapping.
    
    Args:
        payload: Payment mode data with name, description, and optional ledger_account_id
        
    Returns:
        Created payment mode
    """
    try:
        name = payload.name
        
        # Check if mode already exists
        existing = db.query(PaymentMode).filter_by(name=name).first()
        if existing:
            raise ValidationError(f"Payment mode '{name}' already exists")
        
        # Create mode
        mode = PaymentMode(
            name=name,
            description=payload.description or None,
            is_active=True
        )
        db.add(mode)
        db.commit()
        db.refresh(mode)
        
        logger.info(f"Created payment mode: {mode.name} (ID: {mode.id})")
        return PaymentModeLedgerResponse.from_orm(mode)
    except ValidationError:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        logger.error(f"Error creating payment mode: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to create payment mode: {str(e)}")


@router.put("/payment-modes/{mode_id}/ledger", response_model=PaymentModeLedgerResponse)
def update_payment_mode_ledger(
    mode_id: int,
    update: PaymentModeLedgerCreate,
    db: Session = Depends(get_db)
):
    """
    Update the ledger account mapping for a payment mode.
    
    This links a payment method (e.g., Cash, Bank Transfer) to its
    corresponding general ledger account for automatic posting.
    
    Args:
        mode_id: Payment mode ID
        update: Update payload with ledger_account_id
        
    Returns:
        Updated payment mode
    """
    try:
        mode = db.query(PaymentMode).filter(PaymentMode.id == mode_id).first()
        
        if not mode:
            raise RecordNotFoundError(f"Payment mode {mode_id} not found")
        
        # Verify account exists if provided
        if update.ledger_account_id:
            account = db.query(ChartOfAccount).filter(
                ChartOfAccount.id == update.ledger_account_id
            ).first()
            if not account:
                raise ValidationError(f"Account with ID {update.ledger_account_id} not found")
            
            # Warn if not postable, but allow the mapping anyway
            if not account.allow_posting:
                logger.warning(
                    f"Payment mode '{mode.name}' mapped to non-postable account '{account.name}' ({account.code}). "
                    f"This may cause issues during GL posting."
                )
            
            # Type validation: should be Bank, Cash, or Current account
            account_type = (account.account_type or "").lower()
            if not any(t in account_type for t in ["bank", "cash", "current"]):
                logger.warning(
                    f"Account '{account.name}' type is '{account_type}' - "
                    f"normally should be Bank/Cash/Current for payment mode"
                )
        
        old_ledger_id = mode.ledger_account_id
        mode.ledger_account_id = update.ledger_account_id
        mode.updated_at = datetime.utcnow()
        db.commit()
        db.refresh(mode)
        
        logger.info(
            f"Updated payment mode '{mode.name}' ledger: {old_ledger_id} → {update.ledger_account_id}"
        )
        return PaymentModeLedgerResponse.from_orm(mode)
    except (ValidationError, RecordNotFoundError):
        raise
    except Exception as e:
        db.rollback()
        logger.error(f"Error updating payment mode ledger: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to update payment mode: {str(e)}")


@router.post("/payment-modes/seed", status_code=201)
def seed_default_payment_modes(db: Session = Depends(get_db)):
    """
    Initialize default payment modes (idempotent).
    
    Creates standard payment modes if they don't exist.
    Does NOT automatically map ledger accounts - admin must do that.
    
    Returns:
        dict with created count and total modes
    """
    try:
        default_modes = [
            ("Cash", "Payment by cash/currency"),
            ("Cheque", "Payment by cheque"),
            ("Bank Transfer", "Payment via bank transfer (NEFT/RTGS/IMPS)"),
            ("Demand Draft", "Payment by demand draft"),
            ("UPI", "Payment via UPI (Unified Payments Interface)"),
            ("Credit Card", "Payment via credit card"),
        ]
        
        created_count = 0
        for mode_name, mode_desc in default_modes:
            existing = db.query(PaymentMode).filter_by(name=mode_name).first()
            if not existing:
                mode = PaymentMode(
                    name=mode_name,
                    description=mode_desc,
                    is_active=True
                )
                db.add(mode)
                created_count += 1
        
        db.commit()
        
        total_modes = db.query(PaymentMode).filter_by(is_active=True).count()
        
        logger.info(
            f"Seeded payment modes: created {created_count}, total active: {total_modes}"
        )
        
        return {
            "message": "Default payment modes initialized",
            "created": created_count,
            "total": total_modes,
        }
    except Exception as e:
        db.rollback()
        logger.error(f"Error seeding payment modes: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to seed payment modes: {str(e)}")


# --------------------------------------------------------------------------
# Unified Event-Driven Posting Endpoint
# --------------------------------------------------------------------------

from app.services.accounting.posting_engine import PostingEngine
from app.schemas.accounting.post_event import (
    PostEventRequest,
    PostEventResponse,
    AccountingEventResponse,
    AccountingEventCreate,
    AccountingEventUpdate,
    AccountingEventDetailedResponse,
    AccountingEventMappingLineCreate,
    AccountingEventMappingLineResponse,
    AccountingEventMappingLineUpdate,
)
from app.models.accounting import AccountingEvent, AccountingEventMappingLine


@router.post("/post-event", response_model=PostEventResponse, status_code=202)
def post_event(
    payload: PostEventRequest,
    db: Session = Depends(get_db)
):
    """
    Unified event-driven posting endpoint.
    
    This is the single entry point for all accounting events. It:
    1. Loads event configuration from database
    2. Finds all mapping lines for the event
    3. Creates journal entry with all dimensions
    4. Creates journal lines from mapping
    5. Posts to general ledger (optional)
    
    Supports all event types: SALES_INVOICE, PURCHASE_INVOICE, CUSTOMER_PAYMENT, etc.
    
    No hardcoded accounts - all configured via database tables.
    """
    try:
        engine = PostingEngine(db)
        result = engine.post_event(
            event_type=payload.event_type,
            reference_id=payload.reference_id,
            reference_number=payload.reference_number,
            company_id=payload.company_id,
            branch_id=payload.branch_id,
            currency=payload.currency,
            exchange_rate=payload.exchange_rate,
            amount=payload.amount,
            event_data=payload.event_data,
            description=payload.description or f"{payload.event_type} - {payload.reference_number}",
            auto_post=payload.auto_post,
            created_by=0  # TODO: Get from auth context
        )
        
        return PostEventResponse(**result)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


# --------------------------------------------------------------------------
# Accounting Event Management Endpoints
# --------------------------------------------------------------------------

@router.get("/events", response_model=list[AccountingEventResponse])
def list_accounting_events(is_active: Optional[bool] = Query(None), db: Session = Depends(get_db)):
    query = (
        db.query(
            AccountingEvent,
            func.count(AccountingEventMappingLine.id).label("mapping_count")
        )
        .outerjoin(AccountingEventMappingLine)
        .group_by(AccountingEvent.id)
    )

    if is_active is not None:
        query = query.filter(AccountingEvent.is_active == is_active)

    results = query.order_by(AccountingEvent.event_code).all()

    return [
        AccountingEventResponse(
            id=e[0].id,
            event_code=e[0].event_code,
            event_name=e[0].event_name,
            description=e[0].description,
            is_active=e[0].is_active,
            created_at=e[0].created_at,
            updated_at=e[0].updated_at,
            mapping_count=e[1] or 0
        )
        for e in results
    ]


@router.get("/events/{event_id}", response_model=AccountingEventDetailedResponse)
def get_accounting_event(event_id: int, db: Session = Depends(get_db)):
    """
    Get detailed event including all mapping lines (eagerly loaded).
    """
    event = (
        db.query(AccountingEvent)
        .filter(AccountingEvent.id == event_id)
        .options(
            # Eagerly load mapping_lines + their account relationship
            joinedload(AccountingEvent.mapping_lines)
                .joinedload(AccountingEventMappingLine.account)
        )
        .first()
    )

    if not event:
        raise HTTPException(status_code=404, detail="Accounting event not found")

    # Optional: sort in Python (or do it in DB with order_by on relationship)
    sorted_lines = sorted(event.mapping_lines, key=lambda x: x.sequence or 0)

    return AccountingEventDetailedResponse(
        id=event.id,
        event_code=event.event_code,
        event_name=event.event_name,
        description=event.description,
        is_active=event.is_active,
        created_at=event.created_at,
        updated_at=event.updated_at,
        mapping_lines=[
            AccountingEventMappingLineResponse.from_orm(line)
            for line in sorted_lines
        ]
    )


@router.post("/events", response_model=AccountingEventResponse, status_code=201)
def create_accounting_event(
    event_create: AccountingEventCreate,
    db: Session = Depends(get_db)
):
    """Create a new accounting event type."""
    # Check if event code already exists
    existing = db.query(AccountingEvent).filter(
        AccountingEvent.event_code == event_create.event_code
    ).first()
    
    if existing:
        raise HTTPException(
            status_code=409,
            detail=f"Event code already exists: {event_create.event_code}"
        )
    
    event = AccountingEvent(
        event_code=event_create.event_code,
        event_name=event_create.event_name,
        description=event_create.description,
        is_active=event_create.is_active
    )
    
    db.add(event)
    db.commit()
    db.refresh(event)
    
    return AccountingEventResponse.from_orm(event)


@router.put("/events/{event_id}", response_model=AccountingEventResponse)
def update_accounting_event(
    event_id: int,
    event_update: AccountingEventUpdate,
    db: Session = Depends(get_db)
):
    """Update an accounting event."""
    event = db.query(AccountingEvent).filter(AccountingEvent.id == event_id).first()
    
    if not event:
        raise HTTPException(status_code=404, detail="Accounting event not found")
    
    update_data = event_update.dict(exclude_unset=True)
    for field, value in update_data.items():
        setattr(event, field, value)
    
    event.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(event)
    
    return AccountingEventResponse.from_orm(event)


# --------------------------------------------------------------------------
# Event Mapping Line Management Endpoints
# --------------------------------------------------------------------------

@router.post("/events/{event_id}/mapping-lines", response_model=AccountingEventMappingLineResponse, status_code=201)
def create_mapping_line(
    event_id: int,
    mapping_create: AccountingEventMappingLineCreate,
    db: Session = Depends(get_db)
):
    """Create a new mapping line for an event."""
    # Verify event exists
    event = db.query(AccountingEvent).filter(AccountingEvent.id == event_id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Accounting event not found")
    
    # Verify account exists
    account = db.query(ChartOfAccount).filter(ChartOfAccount.id == mapping_create.account_id).first()
    if not account:
        raise HTTPException(status_code=400, detail=f"Account not found: {mapping_create.account_id}")
    
    # Create mapping line
    mapping_line = AccountingEventMappingLine(
        event_id=event_id,
        account_id=mapping_create.account_id,
        entry_type=mapping_create.entry_type,
        sequence=mapping_create.sequence,
        source_field=mapping_create.source_field
    )
    
    db.add(mapping_line)
    db.commit()
    db.refresh(mapping_line)
    
    return AccountingEventMappingLineResponse.from_orm(mapping_line)


@router.put("/mapping-lines/{line_id}", response_model=AccountingEventMappingLineResponse)
def update_mapping_line(
    line_id: int,
    mapping_update: AccountingEventMappingLineUpdate,
    db: Session = Depends(get_db)
):
    """Update an event mapping line."""
    line = db.query(AccountingEventMappingLine).filter(AccountingEventMappingLine.id == line_id).first()
    
    if not line:
        raise HTTPException(status_code=404, detail="Mapping line not found")
    
    # Verify account if updated
    if mapping_update.account_id:
        account = db.query(ChartOfAccount).filter(ChartOfAccount.id == mapping_update.account_id).first()
        if not account:
            raise HTTPException(status_code=400, detail=f"Account not found: {mapping_update.account_id}")
    
    update_data = mapping_update.dict(exclude_unset=True)
    for field, value in update_data.items():
        setattr(line, field, value)
    
    line.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(line)
    
    return AccountingEventMappingLineResponse.from_orm(line)


@router.delete("/mapping-lines/{line_id}", status_code=204)
def delete_mapping_line(
    line_id: int,
    db: Session = Depends(get_db)
):
    """Delete an event mapping line."""
    line = db.query(AccountingEventMappingLine).filter(AccountingEventMappingLine.id == line_id).first()
    
    if not line:
        raise HTTPException(status_code=404, detail="Mapping line not found")
    
    db.delete(line)
    db.commit()


@router.get("/chart-of-accounts")
def get_chart_of_accounts(
    is_active: Optional[bool] = Query(None),
    db: Session = Depends(get_db)
):
    """Get list of chart of accounts, optionally filtered by active status."""
    query = db.query(ChartOfAccount)
    
    if is_active is not None:
        query = query.filter(ChartOfAccount.is_active == is_active)
    
    accounts = query.order_by(ChartOfAccount.code).all()
    
    return {
        "data": [
            {
                "id": a.id,
                "code": a.code,
                "name": a.name,
                "description": a.description,
                "account_type": a.account_type,
                "is_group": a.is_group,
                "currency": a.currency,
                "is_active": a.is_active,
            }
            for a in accounts
        ]
    }
