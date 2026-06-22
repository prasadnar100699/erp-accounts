# backend/app/api/v1/payment_mode.py
"""
Payment Mode API endpoints - handles payment methods and their GL account mappings.

Endpoints:
- GET /payment-modes : List all payment modes with ledger mappings
- GET /payment-modes/{mode_id} : Get specific payment mode
- POST /payment-modes : Create new payment mode
- PUT /payment-modes/{mode_id}/ledger : Update ledger account mapping
- POST /payment-modes/seed : Initialize default payment modes
"""

from fastapi import APIRouter, Depends, HTTPException, Body
from sqlalchemy.orm import Session, contains_eager
import logging

from app.api.deps import get_db
from app.models.accounting.payment_mode import PaymentMode
from app.models.accounting.chart_of_accounts import ChartOfAccount
from app.schemas.accounting.payment_mode import (
    PaymentModeResponse,
    PaymentModeCreate,
    PaymentModeLedgerUpdate,
)
from app.core.exceptions import ValidationError, RecordNotFoundError

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/payment-modes", tags=["payment-modes"])


# app/api/v1/payment_mode.py (update list_payment_modes)

@router.get("", response_model=list[PaymentModeResponse])
def list_payment_modes(db: Session = Depends(get_db)):
    modes = (
        db.query(PaymentMode)
        .outerjoin(ChartOfAccount, PaymentMode.ledger_account_id == ChartOfAccount.id)
        .options(contains_eager(PaymentMode.ledger_account))
        .filter(PaymentMode.is_active == True)
        .all()
    )
    
    return [
        {
            "id": m.id,
            "name": m.name,
            "description": m.description,
            "ledger_account_id": m.ledger_account_id,
            "ledger_account": (
                {
                    "id": m.ledger_account.id,
                    "code": m.ledger_account.code,
                    "name": m.ledger_account.name,
                    "full_name": f"{m.ledger_account.code} - {m.ledger_account.name}"
                } if m.ledger_account else None
            ),
            "is_active": m.is_active,
        }
        for m in modes
    ]


@router.get("/{mode_id}", response_model=PaymentModeResponse)
def get_payment_mode(mode_id: int, db: Session = Depends(get_db)):
    """
    Get a specific payment mode with ledger mapping details.
    
    Args:
        mode_id: Payment mode ID (primary key)
    
    Returns:
        Payment mode with ledger account details
    """
    try:
        mode = db.query(PaymentMode).filter_by(id=mode_id).first()
        if not mode:
            raise RecordNotFoundError(f"Payment mode {mode_id} not found")
        return mode
    except RecordNotFoundError:
        raise
    except Exception as e:
        logger.error(f"Error fetching payment mode {mode_id}: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to fetch payment mode: {str(e)}")


@router.post("", response_model=PaymentModeResponse, status_code=201)
def create_payment_mode(
    data: PaymentModeCreate,
    db: Session = Depends(get_db)
):
    """
    Create a new payment mode (without ledger mapping by default).
    
    Args:
        data: Payment mode creation data
    
    Returns:
        Created payment mode
    """
    try:
        # Check if mode already exists
        existing = db.query(PaymentMode).filter_by(name=data.name).first()
        if existing:
            raise ValidationError(f"Payment mode '{data.name}' already exists")
        
        mode = PaymentMode(
            name=data.name,
            description=data.description,
            is_active=True
        )
        db.add(mode)
        db.commit()
        db.refresh(mode)
        
        logger.info(f"Created payment mode: {mode.name} (ID: {mode.id})")
        return mode
    except ValidationError:
        raise
    except Exception as e:
        db.rollback()
        logger.error(f"Error creating payment mode: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to create payment mode: {str(e)}")


@router.put("/{mode_id}/ledger", response_model=PaymentModeResponse)
def update_payment_mode_ledger(
    mode_id: int,
    request: PaymentModeLedgerUpdate,
    db: Session = Depends(get_db)
):
    """
    Update the ledger account mapping for a payment mode.
    
    Args:
        mode_id: Payment mode ID
        request: Update request with ledger_account_id
    
    Returns:
        Updated payment mode with new ledger mapping
    """
    try:
        # Verify payment mode exists
        mode = db.query(PaymentMode).filter_by(id=mode_id).first()
        if not mode:
            raise RecordNotFoundError(f"Payment mode {mode_id} not found")
        
        # Verify ledger account exists and is postable
        ledger = db.query(ChartOfAccount).filter_by(id=request.ledger_account_id).first()
        if not ledger:
            raise ValidationError(f"Chart of account {request.ledger_account_id} not found")
        
        if not ledger.allow_posting:
            raise ValidationError(
                f"Account '{ledger.name}' ({ledger.code}) is not marked as postable. "
                f"Cannot use for GL posting."
            )
        
        # Type validation: should be Bank, Cash, or Current account
        account_type = (ledger.account_type or "").lower()
        if not any(t in account_type for t in ["bank", "cash", "current"]):
            logger.warning(
                f"Account '{ledger.name}' type is '{account_type}' - "
                f"normally should be Bank/Cash/Current for payment mode"
            )
        
        # Update the mapping
        old_ledger_id = mode.ledger_account_id
        mode.ledger_account_id = request.ledger_account_id
        db.commit()
        db.refresh(mode)
        
        logger.info(
            f"Updated payment mode '{mode.name}' ledger: "
            f"{old_ledger_id} → {request.ledger_account_id} ({ledger.code})"
        )
        return mode
    except (ValidationError, RecordNotFoundError):
        raise
    except Exception as e:
        db.rollback()
        logger.error(f"Error updating payment mode ledger: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to update payment mode: {str(e)}")


@router.post("/seed", status_code=201)
def seed_default_payment_modes(db: Session = Depends(get_db)):
    """
    Initialize default payment modes (idempotent).
    
    Creates standard payment modes if they don't exist.
    Does NOT automatically map ledger accounts - admin must do that.
    
    Returns:
        {
            "message": "Default payment modes initialized",
            "created": <count>,
            "total": <total modes>
        }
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
