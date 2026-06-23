"""
Expense Claims API Endpoints
Handles expense claim management and HRMS synchronization
"""
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from typing import List, Optional
from datetime import datetime, date
from decimal import Decimal
from pydantic import BaseModel, Field
import json

from app.api.deps import get_db, get_current_user
from app.models.expenses.expense_claim import ExpenseClaim, ExpenseClaimStatus
from app.integrations.hrms_service import hrms_service, HRMSExpenseClaimSyncError
from app.core.logging import logger
from app.services.expense_service import ExpenseService
from app.schemas.expenses.expense_voucher import ExpenseVoucherCreate


# ── Pydantic Schemas ────────────────────────────────────────────────────────

class ExpenseClaimResponse(BaseModel):
    """Response schema for expense claim"""
    id: int
    hrms_claim_id: str
    employee_id: str
    employee_name: str
    employee_email: Optional[str] = None
    department: Optional[str] = None
    claim_date: str  # Use string for date serialization
    submitted_date: str  # Use string for date serialization
    claim_description: Optional[str] = None
    amount: float  # Convert Decimal to float for JSON serialization
    currency: str
    category: str
    status: str
    cost_center: Optional[str] = None
    approved_by: Optional[str] = None
    approved_date: Optional[str] = None  # Use string for date serialization
    rejection_reason: Optional[str] = None
    paid_date: Optional[str] = None  # Use string for date serialization
    reference_number: Optional[str] = None
    created_at: str  # Use string for datetime serialization
    updated_at: str  # Use string for datetime serialization
    synced_from_hrms_at: Optional[str] = None  # Use string for datetime serialization
    
    class Config:
        from_attributes = True
    
    @classmethod
    def from_orm(cls, obj):
        """Convert ORM object to response model with proper type conversion"""
        return cls(
            id=obj.id,
            hrms_claim_id=obj.hrms_claim_id,
            employee_id=obj.employee_id,
            employee_name=obj.employee_name,
            employee_email=obj.employee_email,
            department=obj.department,
            claim_date=obj.claim_date.isoformat() if isinstance(obj.claim_date, date) else str(obj.claim_date),
            submitted_date=obj.submitted_date.isoformat() if isinstance(obj.submitted_date, date) else str(obj.submitted_date),
            claim_description=obj.claim_description,
            amount=float(obj.amount) if isinstance(obj.amount, Decimal) else obj.amount,
            currency=obj.currency,
            category=obj.category,
            status=obj.status,
            cost_center=obj.cost_center,
            approved_by=obj.approved_by,
            approved_date=obj.approved_date.isoformat() if obj.approved_date and isinstance(obj.approved_date, date) else obj.approved_date,
            rejection_reason=obj.rejection_reason,
            paid_date=obj.paid_date.isoformat() if obj.paid_date and isinstance(obj.paid_date, date) else obj.paid_date,
            reference_number=obj.reference_number,
            created_at=obj.created_at.isoformat() if isinstance(obj.created_at, datetime) else str(obj.created_at),
            updated_at=obj.updated_at.isoformat() if isinstance(obj.updated_at, datetime) else str(obj.updated_at),
            synced_from_hrms_at=obj.synced_from_hrms_at.isoformat() if obj.synced_from_hrms_at and isinstance(obj.synced_from_hrms_at, datetime) else obj.synced_from_hrms_at,
        )


class ExpenseClaimsListResponse(BaseModel):
    """Response schema for paginated list of claims"""
    total: int
    skip: int
    limit: int
    data: List[ExpenseClaimResponse]


class SyncResponse(BaseModel):
    """Response schema for sync operation"""
    success: bool
    message: str
    claims_synced: int
    new_claims: int
    updated_claims: int
    errors: List[str] = []


class ClaimStatisticsResponse(BaseModel):
    """Response schema for claim statistics"""
    total_claims: int
    total_amount: float
    by_status: dict
    by_category: dict


# ── Router Setup ────────────────────────────────────────────────────────────

router = APIRouter(
    prefix="/expenses",
    tags=["Expenses"]
)


# ── Health Check ────────────────────────────────────────────────────────────

@router.get("/health")
async def health():
    """Health check endpoint for expenses service"""
    return {"status": "ok", "service": "expenses"}


# ── Expense Claims Endpoints ────────────────────────────────────────────────

@router.post("/claims/sync")
async def sync_expense_claims(
    db: Session = Depends(get_db),
    from_date: Optional[str] = Query(None, description="ISO format date to sync from (e.g., 2026-01-01)")
) -> SyncResponse:
    """
    Sync expense claims from HRMS service to local database
    
    This endpoint:
    1. Connects to HRMS service using configured URL
    2. Fetches new/updated expense claims
    3. Stores them in local database
    4. Returns sync statistics
    
    Query Parameters:
    - from_date: Optional ISO date string to sync from. If not provided, syncs from last 30 days
    
    Returns:
    - success: Whether sync completed successfully
    - claims_synced: Total claims processed
    - new_claims: New claims added
    - updated_claims: Existing claims updated
    - errors: Any errors encountered during sync
    """
    try:
        # Parse from_date if provided
        sync_from_date = None
        if from_date:
            try:
                sync_from_date = datetime.fromisoformat(from_date)
            except ValueError:
                raise HTTPException(status_code=400, detail="Invalid date format. Use ISO format: YYYY-MM-DD")
        
        # Get count before sync
        count_before = db.query(ExpenseClaim).count()
        
        # Perform sync
        synced_claims = await hrms_service.fetch_new_claims(db, sync_from_date)
        
        # Get count after sync
        count_after = db.query(ExpenseClaim).count()
        new_claims = max(0, count_after - count_before)
        updated_claims = len(synced_claims) - new_claims
        
        logger.info(f"Expense claims sync completed: {len(synced_claims)} total, {new_claims} new, {updated_claims} updated")
        
        return SyncResponse(
            success=True,
            message=f"Successfully synced expense claims from HRMS",
            claims_synced=len(synced_claims),
            new_claims=new_claims,
            updated_claims=updated_claims,
            errors=[]
        )
        
    except HRMSExpenseClaimSyncError as e:
        logger.error(f"HRMS sync error: {str(e)}")
        raise HTTPException(status_code=503, detail=f"Failed to sync from HRMS: {str(e)}")
    except Exception as e:
        logger.error(f"Unexpected error during expense claims sync: {str(e)}")
        raise HTTPException(status_code=500, detail=f"Unexpected error during sync: {str(e)}")


@router.get("/claims", response_model=ExpenseClaimsListResponse)
async def get_expense_claims(
    db: Session = Depends(get_db),
    employee_id: Optional[str] = Query(None, description="Filter by employee ID"),
    status: Optional[str] = Query(None, description="Filter by status"),
    category: Optional[str] = Query(None, description="Filter by category"),
    skip: int = Query(0, ge=0, description="Number of records to skip"),
    limit: int = Query(50, ge=1, le=500, description="Number of records to return")
) -> ExpenseClaimsListResponse:
    """
    Get paginated list of expense claims with optional filtering
    
    Query Parameters:
    - employee_id: Filter by specific employee
    - status: Filter by claim status (Draft, Submitted, Approved, Paid, Rejected, Cancelled)
    - category: Filter by expense category
    - skip: Pagination offset (default: 0)
    - limit: Number of records per page (default: 50, max: 500)
    
    Returns:
    - Paginated list of expense claims
    """
    try:
        claims, total = await hrms_service.get_synced_claims(
            db,
            employee_id=employee_id,
            status=status,
            category=category,
            skip=skip,
            limit=limit
        )
        
        return ExpenseClaimsListResponse(
            total=total,
            skip=skip,
            limit=limit,
            data=[ExpenseClaimResponse.from_orm(claim) for claim in claims]
        )
        
    except Exception as e:
        logger.error(f"Error fetching expense claims: {str(e)}")
        raise HTTPException(status_code=500, detail="Failed to fetch expense claims")


@router.get("/claims/{claim_id}", response_model=ExpenseClaimResponse)
async def get_expense_claim(
    claim_id: int,
    db: Session = Depends(get_db)
):
    """
    Get a specific expense claim by ID
    
    Path Parameters:
    - claim_id: The ID of the expense claim
    
    Returns:
    - Expense claim details
    """
    try:
        claim = db.query(ExpenseClaim).filter(ExpenseClaim.id == claim_id).first()
        
        if not claim:
            raise HTTPException(status_code=404, detail=f"Expense claim {claim_id} not found")
        
        return ExpenseClaimResponse.from_orm(claim)
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error fetching expense claim {claim_id}: {str(e)}")
        raise HTTPException(status_code=500, detail="Failed to fetch expense claim")


@router.get("/claims/by-employee/{employee_id}", response_model=ExpenseClaimsListResponse)
async def get_employee_expense_claims(
    employee_id: str,
    db: Session = Depends(get_db),
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=500)
):
    """
    Get all expense claims for a specific employee
    
    Path Parameters:
    - employee_id: The employee ID
    
    Query Parameters:
    - skip: Pagination offset
    - limit: Number of records per page
    
    Returns:
    - Paginated list of employee's expense claims
    """
    try:
        claims, total = await hrms_service.get_synced_claims(
            db,
            employee_id=employee_id,
            skip=skip,
            limit=limit
        )
        
        return ExpenseClaimsListResponse(
            total=total,
            skip=skip,
            limit=limit,
            data=[ExpenseClaimResponse.from_orm(claim) for claim in claims]
        )
        
    except Exception as e:
        logger.error(f"Error fetching claims for employee {employee_id}: {str(e)}")
        raise HTTPException(status_code=500, detail="Failed to fetch employee expense claims")


@router.get("/claims/status/{status}", response_model=ExpenseClaimsListResponse)
async def get_expense_claims_by_status(
    status: str,
    db: Session = Depends(get_db),
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=500)
):
    """
    Get all expense claims with a specific status
    
    Path Parameters:
    - status: Claim status (Draft, Submitted, Approved, Paid, Rejected, Cancelled)
    
    Query Parameters:
    - skip: Pagination offset
    - limit: Number of records per page
    
    Returns:
    - Paginated list of claims with specified status
    """
    try:
        # Validate status
        valid_statuses = [s.value for s in ExpenseClaimStatus]
        if status not in valid_statuses:
            raise HTTPException(
                status_code=400,
                detail=f"Invalid status. Must be one of: {', '.join(valid_statuses)}"
            )
        
        claims, total = await hrms_service.get_synced_claims(
            db,
            status=status,
            skip=skip,
            limit=limit
        )
        
        return ExpenseClaimsListResponse(
            total=total,
            skip=skip,
            limit=limit,
            data=[ExpenseClaimResponse.from_orm(claim) for claim in claims]
        )
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error fetching claims with status {status}: {str(e)}")
        raise HTTPException(status_code=500, detail="Failed to fetch expense claims")


@router.get("/statistics")
async def get_expense_claims_statistics(db: Session = Depends(get_db)) -> ClaimStatisticsResponse:
    """
    Get statistics about expense claims
    
    Returns:
    - total_claims: Total number of claims
    - total_amount: Total amount of all claims
    - by_status: Count of claims grouped by status
    - by_category: Count of claims grouped by category
    """
    try:
        stats = hrms_service.get_claim_statistics(db)
        return ClaimStatisticsResponse(**stats)
        
    except Exception as e:
        logger.error(f"Error generating statistics: {str(e)}")
        raise HTTPException(status_code=500, detail="Failed to generate statistics")

# --- Additional endpoints for manual expense voucher creation (if needed) ---

@router.post("/manual")
async def create_manual_expense(
    payload: ExpenseVoucherCreate,
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    service = ExpenseService(db)
    voucher = await service.create_and_post_manual_expense(payload, current_user.id)
    return {"success": True, "voucher": voucher}