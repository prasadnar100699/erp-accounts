# app/api/v1/accounting.py
from fastapi import APIRouter, Depends, HTTPException, Query, Body, Request, Path
from sqlalchemy.orm import Session
from sqlalchemy import func
from datetime import datetime, timedelta, date
from decimal import Decimal
from typing import List, Optional
from app.core.config import settings
import logging
import random
import string
# Dependencies
from app.api.deps import DBSession, CurrentUser, get_db

# Models
from app.models.audit.accounting_sync_log import AccountingSyncLog
from app.models.accounting.chart_of_accounts import ChartOfAccount
from app.models.accounting.general_ledger import GeneralLedgerEntry

from app.models.accounting import (
    AccountingEvent, 
    AccountingEventMappingLine, 
)
from app.models.accounting.payment_mode import PaymentMode

# Schemas
from app.schemas.accounting.chart_of_accounts import COACreate, COAUpdate
from app.schemas.accounting.general_ledger import GeneralLedgerResponse
from app.schemas.accounting.events import (
    SalesInvoiceEventRequest,
    PurchaseInvoiceEventRequest,
    CustomerPaymentEventRequest,
    SupplierPaymentEventRequest,
    ExpenseEventRequest,
    JournalCreationResponse,
)

# Services
from app.services.ledger_service import fetch_general_ledger
from app.services.accounting.posting_service import PostingService
from app.services.accounting.event_posting_service import EventPostingService
from app.services.audit_service import AuditService
from app.services.ar_service import ARService
from app.services.ap_ledger_service import APLedgerService

# Other
from app.models.ar.ar_invoice_state import ARInvoiceState
from app.models.ap.ap_ledger import APLedger
from app.models.ap.ap_supplier_account import APSupplierAccount
from app.models.integration.commercial_invoice import ExternalCommercialInvoice
from app.models.ap.ap_invoice_state import APInvoiceState
from sqlalchemy.orm import joinedload
from app.schemas.accounting.payment_mode import PaymentModeCreate, PaymentModeResponse
from app.db.sales_db_session import SalesSessionLocal
from app.db.purchase_db_session import PurchaseSessionLocal
from sqlalchemy import text
from app.api.v1.voucher_pdf import voucher_pdf

router = APIRouter(prefix="/accounting", tags=["Accounting"])
logger = logging.getLogger(__name__)

# --------------------------------------------------------------------------
# Helpers
# --------------------------------------------------------------------------
def account_has_postings(account_id: int, db: Session) -> bool:
    """Check if account has any posted ledger entries."""
    
    count = (
        db.query(func.count(GeneralLedgerEntry.id))
        .filter(GeneralLedgerEntry.account_id == account_id)
        .scalar()
    )
    return count > 0

def make_json_serializable(data):
    """Convert Decimals and other non-serializable types to str/int"""
    if isinstance(data, dict):
        return {k: make_json_serializable(v) for k, v in data.items()}
    elif isinstance(data, list):
        return [make_json_serializable(i) for i in data]
    elif isinstance(data, Decimal):
        return str(data)
    elif isinstance(data, (date, datetime)):
        return data.isoformat()
    return data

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
def get_chart_of_accounts_tree(
    db: Session = Depends(get_db)
):
    """
    Optimized COA Tree
    O(n) tree construction
    Suitable for 5,000+ accounts
    """

    accounts = (
        db.query(
            ChartOfAccount.id,
            ChartOfAccount.code,
            ChartOfAccount.name,
            ChartOfAccount.description,
            ChartOfAccount.account_type,
            ChartOfAccount.normal_balance,
            ChartOfAccount.allow_posting,
            ChartOfAccount.is_group,
            ChartOfAccount.is_locked,
            ChartOfAccount.system_account,
            ChartOfAccount.is_active,
            ChartOfAccount.currency,
            ChartOfAccount.parent_id,
            ChartOfAccount.is_default_control,
        )
        .filter(ChartOfAccount.is_active == True)
        .order_by(ChartOfAccount.code.asc())
        .all()
    )

    if not accounts:
        return []

    account_map = {}
    roots = []

    for acc in accounts:
        account_map[acc.id] = {
            "id": acc.id,
            "code": acc.code,
            "name": acc.name,
            "description": acc.description,
            "account_type": acc.account_type,
            "normal_balance": acc.normal_balance,
            "allow_posting": acc.allow_posting,
            "is_group": acc.is_group,
            "is_locked": acc.is_locked,
            "system_account": acc.system_account,
            "is_active": acc.is_active,
            "currency": acc.currency,
            "parent_id": acc.parent_id,
            "is_default_control": acc.is_default_control,
            "children": []
        }

    for acc in accounts:
        node = account_map[acc.id]

        if acc.parent_id is None:
            roots.append(node)
        else:
            parent = account_map.get(acc.parent_id)

            if parent:
                parent["children"].append(node)

    def sort_children(nodes):
        nodes.sort(key=lambda x: x["code"])

        for node in nodes:
            if node["children"]:
                sort_children(node["children"])

    sort_children(roots)

    return roots

@router.get("/coa/next-code")
def get_next_code(parent_id: Optional[int] = Query(None), db: Session = Depends(get_db)):
    """Calculate next available code based on parent (root or child)."""
    return {"nextCode": calculate_next_code(parent_id, db)}

@router.post("/coa", response_model=dict)
def create_account(account: COACreate, db: Session = Depends(get_db)):
    """Create new account (root class, group or posting)."""
    # Auto-generate code if not provided
    if not account.code:
        raise HTTPException(
            status_code=400,
            detail="Account code is required"
        )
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
    # Multi-currency enabled
    # Any account type may have any currency
    # Burundi deployment requirement
    pass
    # Cycle prevention in hierarchy
    if would_create_cycle(0, account.parent_id, db):  # 0 as dummy for new
        raise HTTPException(400, "Selected parent would create a cycle")
    # Ensure allow_posting=1 for new bank accounts (ASSET, under Bank Accounts group)
    parent = None
    if account.parent_id is not None:
        parent = db.query(ChartOfAccount).get(account.parent_id)
    is_bank_account = (
        account.account_type.upper() == "ASSET"
        and parent is not None
        and (parent.code == "1120" or parent.name.lower() == "bank accounts")
        and not account.is_group
    )
    account_data = account.dict(exclude_unset=True)
    if is_bank_account:
        account_data["allow_posting"] = True
    new_account = ChartOfAccount(**account_data)
    db.add(new_account)
    db.commit()
    db.refresh(new_account)
    return new_account.to_dict(include_children=False)
    
@router.patch("/coa/{account_id}", response_model=dict)
def update_account(
    account_id: int,
    updates: COAUpdate,
    db: DBSession,
    current_user: CurrentUser,
    request: Request = None,
    audit_service: AuditService = Depends(lambda db=Depends(get_db): AuditService(db))
):
    """
    Update Chart of Account with cascade code update and full audit logging.
    """
    account = db.query(ChartOfAccount).filter(ChartOfAccount.id == account_id).first()
    if not account:
        raise HTTPException(status_code=404, detail="Account not found")

    update_data = updates.dict(exclude_unset=True)
    old_code = account.code

    old_values = {
        k: getattr(account, k)
        for k in update_data.keys()
        if hasattr(account, k)
    }

    # ====================== VALIDATIONS ======================
    has_postings = account_has_postings(account_id, db)

    if "account_type" in update_data and update_data["account_type"] != account.account_type:
        if has_postings:
            raise HTTPException(400, "Cannot change account type after postings exist")

    if "parent_id" in update_data and update_data["parent_id"] != account.parent_id:
        if has_postings:
            raise HTTPException(400, "Cannot move account after postings exist")
        new_parent_id = update_data["parent_id"]
        if new_parent_id is not None:
            new_parent = db.query(ChartOfAccount).filter(ChartOfAccount.id == new_parent_id).first()
            if not new_parent:
                raise HTTPException(400, "Parent account not found")
            if not new_parent.is_group:
                raise HTTPException(400, "Parent must be a group account")
            if new_parent.account_type != account.account_type:
                raise HTTPException(400, "Parent must have same account type")

    if "is_group" in update_data and update_data["is_group"] != account.is_group:
        if update_data["is_group"] and has_postings:
            raise HTTPException(400, "Cannot convert posting account to group after entries exist")

    # ====================== CODE CHANGE ======================
    code_changed = False
    new_code = None
    if "code" in update_data and update_data["code"] != old_code:
        code_changed = True
        new_code = update_data["code"]

        existing = db.query(ChartOfAccount).filter(
            ChartOfAccount.code == new_code,
            ChartOfAccount.id != account_id
        ).first()
        if existing:
            raise HTTPException(400, f"Account code '{new_code}' already exists")

    # ====================== APPLY UPDATES ======================
    for key, value in update_data.items():
        setattr(account, key, value)

    db.commit()
    db.refresh(account)

    # ====================== AUDIT LOG ======================
    audit_service.log(
        user_id=current_user.get("id") if isinstance(current_user, dict) else getattr(current_user, 'id', 0),
        action="UPDATE",
        entity_type="chart_of_accounts",
        entity_id=account_id,
        old_value=old_values,
        new_value=update_data,
        description=f"Updated COA: {old_code} → {account.code}" if code_changed else f"Updated COA {account.code}"
    )

    # ====================== CASCADE CODE UPDATE ======================
    if code_changed and new_code:
        events_updated = db.query(AccountingEvent).filter(
            AccountingEvent.event_code == old_code
        ).update({
            "event_code": new_code,
            "updated_at": datetime.utcnow(),
            "updated_by": current_user.get("id") if isinstance(current_user, dict) else getattr(current_user, 'id', None)
        })

        mappings_updated = db.query(AccountingEventMappingLine).filter(
            AccountingEventMappingLine.source_field == old_code
        ).update({
            "source_field": new_code,
            "updated_at": datetime.utcnow(),
            "updated_by": current_user.get("id") if isinstance(current_user, dict) else getattr(current_user, 'id', None)
        })

        db.commit()

        if events_updated > 0 or mappings_updated > 0:
            audit_service.log(
                user_id=current_user.get("id") if isinstance(current_user, dict) else getattr(current_user, 'id', 0),
                action="CASCADE_UPDATE",
                entity_type="accounting_event",
                entity_id=account_id,
                old_value={"event_code": old_code},
                new_value={"event_code": new_code},
                description=f"Cascaded code change from COA {account_id}: {old_code} → {new_code}. "
                           f"Updated {events_updated} events and {mappings_updated} mappings."
            )

    return account.to_dict(include_children=False)


@router.delete("/coa/{account_id}")
def delete_account(
    account_id: int,
    db: Session = Depends(get_db)
):
    account = (
        db.query(ChartOfAccount)
        .filter(ChartOfAccount.id == account_id)
        .first()
    )

    if not account:
        raise HTTPException(
            status_code=404,
            detail="Account not found"
        )

    account.is_active = False

    db.commit()

    return {
        "success": True,
        "message": "Account deactivated successfully"
    }
            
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


@router.post("/coa/{account_id}/toggle-lock")
def toggle_lock(
    account_id: int,
    db: Session = Depends(get_db)
):
    account = (
        db.query(ChartOfAccount)
        .filter(ChartOfAccount.id == account_id)
        .first()
    )

    if not account:
        raise HTTPException(
            status_code=404,
            detail="Account not found"
        )

    account.is_locked = not account.is_locked

    db.commit()

    return {
        "success": True,
        "is_locked": account.is_locked,
        "message": (
            "Account locked"
            if account.is_locked
            else "Account unlocked"
        )
    }


@router.get("/payment-modes", response_model=list[PaymentModeResponse])
def get_payment_modes(db: Session = Depends(get_db)):
    """
    Get all payment modes with ledger account mappings.
    
    Returns:
        List of all payment modes including their ledger account mappings
    """
    try:
        modes = db.query(PaymentMode).all()
        logger.info(f"Retrieved {len(modes)} payment modes")
        return modes
    except Exception as e:
        logger.error(f"Error fetching payment modes: {e}")
        raise HTTPException(
            status_code=500,
            detail=f"Failed to fetch payment modes: {str(e)}"
        )


@router.post("/payment-modes", response_model=PaymentModeResponse, status_code=201)
def create_payment_mode(
    data: PaymentModeCreate,
    db: Session = Depends(get_db)
):
    """
    Create a new payment mode with optional ledger account mapping.
    
    Args:
        data: Payment mode creation data (name, description, optional ledger_account_id)
    
    Returns:
        Created payment mode
    """
    try:
        # Check if mode already exists
        existing = db.query(PaymentMode).filter(PaymentMode.name == data.name).first()
        if existing:
            raise HTTPException(
                status_code=400,
                detail=f"Payment mode '{data.name}' already exists"
            )
        
        # Verify ledger account exists if provided
        ledger_account_id = getattr(data, 'ledger_account_id', None)
        if ledger_account_id:
            account = db.query(ChartOfAccount).filter(ChartOfAccount.id == ledger_account_id).first()
            if not account:
                raise HTTPException(status_code=400, detail="Ledger account not found")
        
        mode = PaymentMode(
            name=data.name,
            description=getattr(data, 'description', None),
            ledger_account_id=ledger_account_id,
            is_active=True
        )
        db.add(mode)
        db.commit()
        db.refresh(mode)
        
        logger.info(f"Created payment mode: {mode.name} (ID: {mode.id})")
        return mode
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        logger.error(f"Error creating payment mode: {e}")
        raise HTTPException(
            status_code=500,
            detail=f"Failed to create payment mode: {str(e)}"
        )


@router.put("/payment-modes/{mode_id}/ledger", response_model=PaymentModeResponse)
def update_payment_mode_ledger(
    mode_id: int,
    update: dict,
    db: Session = Depends(get_db)
):
    """
    Update the ledger account mapping for a payment mode.
    
    Parameters:
    - mode_id: Payment mode ID
    - ledger_account_id: Chart of Accounts ID to map
    """
    mode = db.query(PaymentMode).filter(PaymentMode.id == mode_id).first()
    
    if not mode:
        raise HTTPException(status_code=404, detail="Payment mode not found")
    
    ledger_account_id = update.get("ledger_account_id")
    
    if ledger_account_id:
        # Verify account exists
        account = db.query(ChartOfAccount).filter(ChartOfAccount.id == ledger_account_id).first()
        if not account:
            raise HTTPException(status_code=400, detail="Ledger account not found")
    
    mode.ledger_account_id = ledger_account_id
    mode.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(mode)
    
    return mode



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
        auto_post = getattr(payload, 'auto_post', False)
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
            auto_post=auto_post,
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
                "allow_posting": a.allow_posting,
                "currency": a.currency,
                "is_active": a.is_active,
            }
            for a in accounts
        ]
    }


# ────────────────────────────────────────────────────────────────────────────
# ACCOUNT BALANCE ENDPOINT
# ────────────────────────────────────────────────────────────────────────────
@router.get("/accounts/balances")
def get_account_balances(
    account_ids: str = Query(..., description="Comma-separated account IDs"),
    db: Session = Depends(get_db)
):
    ids = [int(i.strip()) for i in account_ids.split(",") if i.strip().isdigit()]
    if not ids:
        return {"balances": {}}

    balances = (
        db.query(
            GeneralLedgerEntry.account_id,
            func.sum(GeneralLedgerEntry.debit - GeneralLedgerEntry.credit).label("balance")
        )
        .filter(GeneralLedgerEntry.account_id.in_(ids))
        .group_by(GeneralLedgerEntry.account_id)
        .all()
    )

    result = {str(acc_id): float(bal or 0) for acc_id, 
    bal in balances}
    
    # Zero for accounts with no entries
    for aid in ids:
        if str(aid) not in result:
            result[str(aid)] = 0.0

    return {"balances": result}

# ────────────────────────────────────────────────────────────────────────────
# FLAT CHART OF ACCOUNTS ENDPOINT
# ────────────────────────────────────────────────────────────────────────────
@router.get("/coa/flat")
def get_coa_flat(
    is_active: bool = True,
    fiscal_period_id: int | None = None,
    db: Session = Depends(get_db)
):
    query = db.query(ChartOfAccount).filter(
        ChartOfAccount.is_active == is_active
    )

    accounts = query.order_by(
        ChartOfAccount.code
    ).all()

    balance_query = (
        db.query(
            GeneralLedgerEntry.account_id,
            func.coalesce(
                func.sum(
                    GeneralLedgerEntry.debit -
                    GeneralLedgerEntry.credit
                ),
                0
            ).label("balance")
        )
    )

    # Apply only fiscal period filter
    if fiscal_period_id:
        balance_query = balance_query.filter(
            GeneralLedgerEntry.fiscal_period_id == fiscal_period_id
        )

    balances = dict(
        balance_query
        .group_by(
            GeneralLedgerEntry.account_id
        )
        .all()
    )

    return {
        "data": [
            {
                "id": a.id,
                "code": a.code,
                "name": a.name,
                "type": a.account_type,
                "currency": a.currency,
                "allow_posting": a.allow_posting,
                "is_group": a.is_group,
                "balance": float(
                    balances.get(a.id, 0)
                )
            }
            for a in accounts
        ],
        "count": len(accounts),
        "timestamp": datetime.utcnow().isoformat()
    }

@router.get("/banks/with-ledger")
def get_banks_with_ledger(db: Session = Depends(get_db)):
    """
    Return list of banks with their mapped ledger accounts.
    Used for payment account dropdown in expense/manual entry.
    """
    try:
        # Assuming you have a Bank model or table (adjust query as per your schema)
        # If you don't have a separate Bank model, use payment modes or COA filtered by type

        # Option A: If you have PaymentMode with ledger mapping
        modes = (
            db.query(PaymentMode)
            .filter(PaymentMode.is_active == True)
            .options(joinedload(PaymentMode.ledger_account))
            .all()
        )

        result = []
        for mode in modes:
            ledger = mode.ledger_account
            result.append({
                "bank_id": mode.id,
                "bank_name": mode.name,
                "account_number": None,  # add if you store it
                "ledger_account_id": ledger.id if ledger else None,
                "ledger_code": ledger.code if ledger else None,
                "ledger_name": ledger.name if ledger else None,
            })

        return result

    except Exception as e:
        logger.exception("Failed to fetch banks with ledger")
        raise HTTPException(status_code=500, detail="Failed to fetch banks with ledger")


# ────────────────────────────────────────────────────────────────────────────
# Purchase Invoice and Sales Invoice Sync API Locked no changes required
# ────────────────────────────────────────────────────────────────────────────
@router.post("/full-sync")
def full_sync(db: Session = Depends(get_db)):
    sales_db = SalesSessionLocal()
    purchase_db = PurchaseSessionLocal()
    
    result = {
        "status": "success",
        "ar_summary": "No AR invoices to sync",
        "ap_summary": "No AP invoices to sync",
        "total_invoices_synced": 0,
        "total_coa_created": 0,
        "total_gl_posted": 0,
        "new_customer_accounts": [],
        "new_supplier_accounts": [],
        "errors": []
    }

    try:
        # ====================== AR SYNC ======================
        ar_posted = 0
        ar_state_created = 0
        try:
            ar_invoices = sales_db.execute(text("""
                SELECT sh.sales_inv_id, sh.sales_inv_no, sh.invoice_date, sh.client_id,
                       COALESCE(sh.final_amount, 0) AS net_amount,
                       COALESCE(sh.tax_amount, 0) AS tax_amount,
                       COALESCE(sh.final_total, 0) AS total_amount,
                       cm.client_name, sh.company_key
                FROM sales_head sh
                LEFT JOIN client_master cm ON sh.client_id = cm.client_id
                WHERE sh.approval_status = 'APPROVED'
                  AND COALESCE(sh.accounting_posted, 0) = 0
                  AND COALESCE(sh.final_total, 0) > 0
            """)).fetchall()

            logger.info(f"[AR-SYNC] Found {len(ar_invoices)} approved invoices ready for sync")

            if ar_invoices:
                event_service = EventPostingService(db)
                posted_refs = {
                    row[0] for row in db.execute(text("""
                        SELECT reference_number FROM journal_entries 
                        WHERE reference_type = 'SALES_INVOICE'
                    """)).fetchall()
                }

                for inv in ar_invoices:
                    sync_log = None
                    try:
                        inv_no = inv.sales_inv_no or f"INV-{inv.sales_inv_id}"
                        if inv_no in posted_refs:
                            continue

                        net = Decimal(str(inv.net_amount or 0))
                        tax = Decimal(str(inv.tax_amount or 0))
                        total = Decimal(str(inv.total_amount or 0))

                        company_key = inv.company_key
                        company_id = int(company_key) if str(company_key).isdigit() else 1

                        # Use today's date as fallback if invoice_date is NULL
                        invoice_date = inv.invoice_date or date.today()

                        context = {
                            "sales_inv_id": int(inv.sales_inv_id),
                            "reference_id": int(inv.sales_inv_id),
                            "reference_no": inv_no,
                            "invoice_number": inv_no,
                            "invoice_date": invoice_date,
                            "client_id": int(inv.client_id) if inv.client_id else None,
                            "customer_name": str(inv.client_name or ""),
                            "net_amount": str(net),
                            "tax_amount": str(tax),
                            "total_amount": str(total),
                            "company_key": company_id
                        }

                        safe_payload = make_json_serializable(context)

                        sync_log = AccountingSyncLog(
                            source_module="SALES_INVOICE",
                            source_id=inv.sales_inv_id,
                            event_code="SALES_INVOICE",
                            reference_no=inv_no,
                            status="PROCESSING",
                            payload_json=safe_payload
                        )
                        db.add(sync_log)
                        db.flush()

                        journal_result = event_service.create_and_post_event_journal(
                            event_code="SALES_INVOICE",
                            context=context,
                            company_id=company_id,
                            currency="BIF",
                            exchange_rate=None,
                            performed_by_id=0,
                            performed_by_name="full-sync-ar"
                        )

                        if journal_result.get("status") == "duplicate":
                            sync_log.status = "DUPLICATE"
                            db.flush()
                            continue

                        if journal_result.get("status") != "posted":
                            sync_log.status = "FAILED"
                            sync_log.error_message = str(journal_result)
                            db.flush()
                            continue

                        # ====================== SUCCESS ======================
                        sync_log.status = "POSTED"
                        if journal_result.get("journal_entry_id"):
                            sync_log.journal_entry_id = journal_result.get("journal_entry_id")
                        db.flush()

                        # === Create ARInvoiceState with safe defaults ===
                        if not db.query(ARInvoiceState).filter_by(source_invoice_id=inv.sales_inv_id).first():
                            due_date = invoice_date  # fallback: same as invoice date

                            ar_state = ARInvoiceState(
                                source_invoice_id=inv.sales_inv_id,
                                invoice_no=inv_no,
                                invoice_date=invoice_date,
                                due_date=due_date,
                                client_id=int(inv.client_id) if inv.client_id else None,
                                company_key=company_id,
                                invoice_amount=total,
                                received_amount=Decimal('0'),
                                outstanding_amount=total,
                                payment_status="OPEN",
                                currency_code="BIF",
                                base_amount=total,
                                base_outstanding=total,
                                # last_receipt_date=None,
                                # notes=None
                            )
                            db.add(ar_state)
                            db.flush()
                            ar_state_created += 1
                            logger.info(f"[AR-SYNC] ✅ ARInvoiceState created for {inv_no}")

                        # Mark as posted in sales
                        sales_db.execute(
                            text("UPDATE sales_head SET accounting_posted = 1 WHERE sales_inv_id = :sid"),
                            {"sid": inv.sales_inv_id}
                        )
                        sales_db.commit()

                        ar_posted += 1
                        posted_refs.add(inv_no)

                    except Exception as e:
                        logger.exception(f"[AR-SYNC] Failed {inv_no}")
                        if sync_log:
                            sync_log.status = "FAILED"
                            sync_log.error_message = str(e)
                            db.flush()
                        result["errors"].append({"type": "AR", "invoice_no": inv_no, "error": str(e)})

                db.commit()
                result["ar_summary"] = f"{ar_posted} AR invoices posted, {ar_state_created} AR states created"
                result["total_invoices_synced"] += ar_posted

        except Exception as e:
            db.rollback()
            sales_db.rollback()
            logger.exception("AR sync failed")
            result["ar_summary"] = f"AR failed: {str(e)}"

        # ====================== AP SYNC ======================
        ap_posted = 0
        ap_state_created = 0
        try:
            ap_invoices = purchase_db.query(ExternalCommercialInvoice).filter(
                ExternalCommercialInvoice.shipment_status == 'GRN-DONE'
            ).all()

            logger.info(f"[AP-SYNC] Found {len(ap_invoices)} GRN-DONE invoices to process")

            if ap_invoices:
                event_service = EventPostingService(db)
                ap_ledger_service = APLedgerService(db)

                posted_ap_refs = {
                    row[0] for row in db.execute(text("""
                        SELECT reference_number FROM journal_entries
                        WHERE reference_type = 'PURCHASE_INVOICE'
                        AND reference_number IS NOT NULL
                    """)).fetchall()
                }

                for idx, inv in enumerate(ap_invoices, 1):
                    sync_log = None
                    
                    try:
                        invoice_key = getattr(inv, 'commercial_invoice_key', None)
                        supplier_key = int(getattr(inv, 'supplier_key', 0) or 0)
                        if supplier_key == 0 or invoice_key is None:
                            continue

                        inv_no = getattr(inv, 'invoice_number', f"INV-{invoice_key}")

                        if inv_no in posted_ap_refs:
                            continue

                        total_amount = Decimal(str(getattr(inv, "total_amount", 0) or 0))
                        tax_amount = Decimal(str(getattr(inv, "tax_amount", 0) or 0))

                        if total_amount <= 0:
                            continue

                        inv_date = getattr(inv, 'invoice_date', date.today())
                        company_key = getattr(inv, 'company_key', 1)

                        # Get currency
                        currency_row = purchase_db.execute(text(f"""
                            SELECT cm.currency_code
                            FROM commercial_invoice ci
                            JOIN sup_prof_inv spi ON spi.sup_prof_inv_key = ci.sup_prof_inv_key
                            JOIN purchase_order po ON po.purchase_order_key = spi.purchase_order_key
                            JOIN {settings.USER_DB_NAME}.currency_master cm 
                                ON cm.currency_key = po.currency_key
                            WHERE ci.commercial_invoice_key = :invoice_id
                        """), {"invoice_id": invoice_key}).fetchone()

                        currency_code = currency_row.currency_code if currency_row else "BIF"

                        # ==========================================
                        # GET INVOICE FX RATE FROM DAILY FX TABLE
                        # ==========================================
                        invoice_fx_rate = None

                        if currency_code.upper() == "BIF":

                            invoice_fx_rate = Decimal("1")

                        else:

                            fx_rate_row = db.execute(text("""
                                SELECT exchange_rate
                                FROM fx_daily_rates
                                WHERE currency_code = :currency_code
                                AND rate_date = :invoice_date
                                ORDER BY rate_id DESC
                                LIMIT 1
                            """), {
                                "company_key": company_id,
                                "currency_code": currency_code,
                                "invoice_date": inv_date
                            }).fetchone()

                            if fx_rate_row:
                                invoice_fx_rate = Decimal(
                                    str(fx_rate_row.exchange_rate)
                                )

                        # ==========================================
                        # BASE VALUE IN BIF
                        # ==========================================
                        if invoice_fx_rate:
                            base_amount = (
                                total_amount *
                                invoice_fx_rate
                            )
                        else:
                            base_amount = total_amount

                        # === AccountingSyncLog (Safe JSON) ===
                        sync_log = AccountingSyncLog(
                            source_module="COMMERCIAL_INVOICE",
                            source_id=invoice_key,
                            event_code="PURCHASE_INVOICE",
                            reference_no=inv_no,
                            status="PROCESSING",
                            payload_json={
                                "supplier_id": supplier_key,
                                "total_amount": str(total_amount),
                                "tax_amount": str(tax_amount),
                                "invoice_number": inv_no
                            }
                        )
                        db.add(sync_log)
                        db.flush()

                        # Context with safe values
                        context = {
                            "commercial_invoice_id": invoice_key,
                            "supplier_id": supplier_key,
                            "reference_id": invoice_key,
                            "reference_no": inv_no,
                            "invoice_number": inv_no,
                            "invoice_date": inv_date,
                            "total_amount": str(total_amount),
                            "net_amount": str(total_amount - tax_amount),
                            "tax_amount": str(tax_amount),
                            "company_key": company_key,
                        }

                        company_id = int(company_key) if str(company_key).isdigit() else 1

                        journal_result = event_service.create_and_post_event_journal(
                            event_code="PURCHASE_INVOICE",
                            context=context,
                            company_id=company_id,
                            currency=currency_code,
                            exchange_rate=None,
                            performed_by_id=0,
                            performed_by_name="full-sync-ap"
                        )

                        if journal_result.get("status") == "duplicate":
                            sync_log.status = "DUPLICATE"
                            db.flush()
                            continue

                        if journal_result.get("status") != "posted":
                            sync_log.status = "FAILED"
                            sync_log.error_message = str(journal_result)
                            db.flush()
                            continue

                        # ====================== SUCCESS ======================
                        sync_log.status = "POSTED"
                        sync_log.response_json = journal_result
                        if journal_result.get("journal_entry_id"):
                            sync_log.journal_entry_id = journal_result.get("journal_entry_id")
                        db.flush()

                        # 1. Mark accounting_posted in commercial_invoice (purchase DB)
                        purchase_db.execute(text("""
                            UPDATE commercial_invoice 
                            SET accounting_posted = 1,
                                accounting_posted_at = NOW(),
                                journal_entry_id = :je_id
                            WHERE commercial_invoice_key = :inv_key
                        """), {
                            "je_id": journal_result.get("journal_entry_id"),
                            "inv_key": invoice_key
                        })
                        purchase_db.commit()

                        # 2. Create APInvoiceState if not exists
                        if not db.query(APInvoiceState).filter_by(source_invoice_id=invoice_key).first():
                            ap_state = APInvoiceState(
                                source_invoice_id=invoice_key,
                                supplier_key=supplier_key,
                                invoice_number=inv_no,
                                invoice_date=inv_date,
                                currency_code=currency_code,

                                total_amount=total_amount,
                                outstanding_amount=total_amount,

                                exchange_rate=invoice_fx_rate,
                                invoice_fx_rate=invoice_fx_rate,

                                payment_fx_rate=None,
                                payment_date=None,

                                base_outstanding=base_amount,

                                status="OPEN",
                                is_closed="N"
                            )
                            db.add(ap_state)
                            db.flush()
                            ap_state_created += 1

                        # AP Ledger
                        try:
                            existing_ledger = db.query(APLedger).filter_by(
                                supplier_key=supplier_key,
                                source_id=invoice_key
                            ).first()
                        except:
                            existing_ledger = None

                        if not existing_ledger:
                            ap_ledger_service.create_invoice_ledger_entry(
                                supplier_key=supplier_key,
                                company_key=str(company_key),
                                invoice_date=inv_date,
                                invoice_number=inv_no,
                                invoice_amount=total_amount,
                                source_id=invoice_key
                            )
                            logger.info(f"[AP-SYNC][{idx}] AP Ledger created")
                        else:
                            logger.info(f"[AP-SYNC][{idx}] AP Ledger already exists")

                        # Supplier Account
                        supplier_account = db.query(APSupplierAccount).filter_by(
                            supplier_key=supplier_key,
                            company_key=str(company_key)
                        ).first()

                        if not supplier_account:
                            supplier_account = APSupplierAccount(
                                supplier_key=supplier_key,
                                company_key=str(company_key),
                                outstanding_amount=total_amount
                            )
                            db.add(supplier_account)
                        else:
                            supplier_account.outstanding_amount = (
                                (supplier_account.outstanding_amount or Decimal('0')) + total_amount
                            )
                        db.flush()

                        # === SUCCESS ===
                        ap_posted += 1
                        posted_ap_refs.add(inv_no)

                    except Exception as e:
                        logger.error(f"[AP-SYNC][{idx}] FAILED {inv_no}: {e}")
                        if sync_log:
                            sync_log.status = "FAILED"
                            sync_log.error_message = str(e)
                            db.flush()
                        result["errors"].append({
                            "type": "AP", 
                            "invoice_key": invoice_key, 
                            "error": str(e)
                        })

            db.commit()
            result["ap_summary"] = f"{len(ap_invoices)} GRN invoices checked, {ap_posted} posted, {ap_state_created} APInvoiceState created"
            result["total_invoices_synced"] += ap_posted
            result["total_gl_posted"] += ap_posted

        except Exception as e:
            db.rollback()
            purchase_db.rollback()
            logger.exception("AP sync failed")
            result["ap_summary"] = f"AP failed: {str(e)}"

            db.commit()
            result["ap_summary"] = f"{len(ap_invoices)} GRN invoices checked, {ap_posted} posted, {ap_state_created} APInvoiceState created"
            result["total_invoices_synced"] += ap_posted
            result["total_gl_posted"] += ap_posted

        except Exception as e:
            db.rollback()
            logger.exception("AP sync failed")
            result["ap_summary"] = f"AP failed: {str(e)}"

        result["total_gl_posted"] = ar_posted + ap_posted
        result["status"] = "success" if result.get("total_gl_posted", 0) > 0 else "no_changes"

        return result

    except Exception as e:
        raise HTTPException(500, f"Full sync failed: {str(e)}")
    finally:
        sales_db.close()
        purchase_db.close()



        
# ───────────────────────────────────────────────────────────────────────────
# LEDGER DROPDOWN ENDPOINT
# ───────────────────────────────────────────────────────────────────────────
@router.get("/ledgers/dropdown")
def get_ledgers_for_dropdown(
    type: Optional[str] = Query(None),           # "cash-bank", "non-cash-bank"
    db: Session = Depends(get_db)
):
    query = db.query(ChartOfAccount).filter(
        ChartOfAccount.is_active == True,
        ChartOfAccount.allow_posting == True,
        ChartOfAccount.is_group == False
    )

    if type == "cash-bank":
        query = query.filter(
            or_(
                ChartOfAccount.name.ilike("%cash%"),
                ChartOfAccount.name.ilike("%bank%")
            )
        )
    elif type == "non-cash-bank":
        query = query.filter(
            ~ChartOfAccount.name.ilike("%cash%"),
            ~ChartOfAccount.name.ilike("%bank%")
        )

    accounts = query.order_by(ChartOfAccount.code).all()

    return {
        "data": [
            {
                "id": a.id,
                "name": a.name,
                "code": a.code,
                "type": a.account_type,
                "currency": a.currency
            } for a in accounts
        ]
    }


        
# --------------------------------------------------------------------------
# DELETE MANUAL VOUCHER ENDPOINT (by id or voucher_number)
# --------------------------------------------------------------------------
@router.delete("/vouchers/{identifier}", status_code=204)
def delete_voucher(
    identifier: str = Path(..., description="Voucher ID (numeric) or voucher_number (e.g. JRN-XXXXXX, RV/2026/XXXX)"),
    db: Session = Depends(get_db),
):
    """
    Delete a draft manual voucher by either:
    - Numeric journal ID (e.g. /vouchers/123)
    - Voucher number (e.g. /vouchers/JRN-000007 or /vouchers/RV/2026/0001)
    Only allowed for non-posted, non-system-generated vouchers.
    """
    from app.models.accounting import JournalEntry, JournalLine

    journal = None

    # Step 1: Try as numeric ID
    if identifier.isdigit():
        try:
            journal = db.query(JournalEntry).filter_by(id=int(identifier)).first()
        except ValueError:
            pass

    # Step 2: Try as voucher_number (most common case from frontend)
    if not journal:
        journal = db.query(JournalEntry).filter_by(voucher_number=identifier).first()

    # Step 3: Extra fallback for legacy JRN-XXXXXX format
    if not journal and identifier.startswith("JRN-"):
        try:
            legacy_id = int(identifier.replace("JRN-", "").lstrip("0"))
            journal = db.query(JournalEntry).filter_by(id=legacy_id).first()
        except (ValueError, TypeError):
            pass

    if not journal:
        raise HTTPException(404, detail=f"Voucher {identifier} not found")

    # Business rules
    if journal.is_posted:
        raise HTTPException(400, detail="Cannot delete a posted voucher")

    if journal.is_system_generated:
        raise HTTPException(403, detail="Cannot delete system-generated vouchers")

    # Delete lines first, then header
    db.query(JournalLine).filter(JournalLine.journal_id == journal.id).delete()
    db.delete(journal)
    db.commit()

    return  # 204 No Content

@router.get("/currencies")
def get_currencies(
    db: Session = Depends(get_db)
):
    rows = db.execute(text("""
        SELECT
            currency_key,
            currency_name,
            currency_code,
            symbol
        FROM alchem_user_service.currency_master
        WHERE COALESCE(active_status,1) = 1
        ORDER BY currency_name
    """)).fetchall()

    return {
        "data": [
            {
                "currency_key": r.currency_key,
                "currency_name": r.currency_name,
                "currency_code": r.currency_code,
                "symbol": r.symbol,
            }
            for r in rows
        ]
    }