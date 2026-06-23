# backend/app/api/v1/journal.py
from fastapi import APIRouter, Depends, HTTPException, Query, Body, Path, status
from sqlalchemy.orm import Session
from decimal import Decimal
from datetime import datetime
from typing import Optional, Dict, Any
from app.api.deps import get_db
import random
import string
from app.models.accounting.chart_of_accounts import ChartOfAccount
from app.models.accounting import (
    JournalEntry,
    JournalLine,
    GeneralLedgerEntry
)

from app.services.accounting.journal_service import JournalService
from app.services.accounting.posting_service import PostingService

import logging

router = APIRouter(prefix="/journals", tags=["Journal Vouchers"])

logger = logging.getLogger(__name__)



# ────────────────────────────────────────────────────────────────────────────
# GET ALL JOURNALS / VOUCHERS - WITH PROPER PAGINATION
# ────────────────────────────────────────────────────────────────────────────
@router.get("/journals", response_model=dict)
def get_journals(
    limit: int = Query(20, ge=1, le=1000, description="Items per page"),
    offset: int = Query(0, ge=0, description="Skip N records"),
    page: Optional[int] = Query(None, ge=1, description="Page number (alternative to offset)"),
    search: Optional[str] = Query(None),
    voucher_type: Optional[str] = Query(None),
    source: Optional[str] = Query(None),
    from_date: Optional[str] = Query(None),
    to_date: Optional[str] = Query(None),
    is_posted: Optional[bool] = Query(None),
    fiscal_period_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
):
    """
    Get Journal / Voucher List with proper pagination and filtering.
    """
    try:
        from sqlalchemy import or_
        from app.models.accounting import JournalEntry

        # Handle page -> offset conversion for frontend convenience
        if page is not None:
            offset = (page - 1) * limit

        query = db.query(JournalEntry)

        # ── Filters ─────────────────────────────────────
        if is_posted is not None:
            query = query.filter(JournalEntry.is_posted == is_posted)

        if voucher_type:
            query = query.filter(JournalEntry.voucher_type == voucher_type.strip().upper())

        if source:
            query = query.filter(JournalEntry.reference_type == source)

        if search:
            search_text = f"%{search.strip()}%"
            query = query.filter(
                or_(
                    JournalEntry.voucher_number.ilike(search_text),
                    JournalEntry.reference_number.ilike(search_text),
                    JournalEntry.description.ilike(search_text),
                )
            )

        if from_date:
            query = query.filter(JournalEntry.date >= from_date)
        if to_date:
            query = query.filter(JournalEntry.date <= to_date)

        if fiscal_period_id is not None:
            query = query.filter(
                or_(
                    JournalEntry.fiscal_period_id == fiscal_period_id,
                    JournalEntry.fiscal_period_id.is_(None)
                )
            )

        # ── Total Count (independent of pagination) ─────
        total = query.count()

        # ── Fetch paginated data ────────────────────────
        journals = (
            query
            .order_by(JournalEntry.id.desc())
            .offset(offset)
            .limit(limit)
            .all()
        )

        # ── Format Response ─────────────────────────────
        data = []
        for j in journals:
            debit_total = sum(float(line.debit or 0) for line in getattr(j, "lines", []))
            credit_total = sum(float(line.credit or 0) for line in getattr(j, "lines", []))

            amount = max(debit_total, credit_total)

            is_reversal = bool(
                j.reference_number
                and isinstance(j.reference_number, str)
                and j.reference_number.startswith("REV-")
            )

            status_str = (
                "reversed" if is_reversal
                else ("posted" if j.is_posted else "draft")
            )

            particulars = j.description or ""

            if not particulars and getattr(j, "lines", None):
                account_names = []

                for line in j.lines:
                    if getattr(line, "account", None):
                        account_names.append(line.account.name)

                particulars = ", ".join(list(dict.fromkeys(account_names)))

            data.append({
                "id": j.id,
                "date": j.date.isoformat() if j.date else None,
                "description": j.description,
                "particulars": particulars,      # <-- ADD THIS
                "reference_type": j.reference_type,
                "reference_number": j.reference_number,
                "voucher_number": j.voucher_number,
                "voucher_type": j.voucher_type or "JOURNAL",
                "amount": round(float(amount), 2),
                "is_posted": j.is_posted,
                "is_system_generated": j.is_system_generated,
                "is_reversal": is_reversal,
                "status": status_str,
                "posted_at": j.posted_at.isoformat() if getattr(j, 'posted_at', None) else None,
            })

        return {
            "data": data,
            "total": total,           # ← Critical for AntD pagination
            "limit": limit,
            "offset": offset,
            "page": (offset // limit) + 1 if limit > 0 else 1,
            "total_pages": (total + limit - 1) // limit if limit > 0 else 0,
        }

    except Exception as e:
        logger.exception(f"Get journals failed: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))



@router.patch("/journals/{journal_id}", response_model=dict)
def update_manual_journal(
    journal_id: int = Path(..., description="Journal ID to update"),
    payload: dict = Body(...),
    db: Session = Depends(get_db),
):
    """
    Update manual journal voucher.
    Only allowed if voucher is not posted.
    """
    try:
        journal = db.query(JournalEntry).filter_by(
            id=journal_id
        ).first()
        if not journal:
            raise HTTPException(
                404,
                f"Journal {journal_id} not found"
            )
        if journal.is_posted:
            raise HTTPException(
                400,
                "Cannot edit a posted journal"
            )
        required_fields = [
            "date",
            "narration",
            "lines"
        ]
        for field in required_fields:
            if field not in payload:
                raise ValueError(
                    f"Missing required field: {field}"
                )
        if not payload.get("fiscal_period_id"):
            raise ValueError(
                "Fiscal period is required"
            )
        if not payload.get("company_key"):
            raise ValueError(
                "Company key is required"
            )
        lines = payload.get("lines") or []
        if (
            not isinstance(lines, list)
            or len(lines) < 2
        ):
            raise ValueError(
                "At least two lines are required"
            )
        total_debit = Decimal("0")
        total_credit = Decimal("0")
        for ln in lines:
            acc_id = ln.get("account_id")
            if not acc_id:
                raise ValueError(
                    "Each line must have account_id"
                )
            debit = Decimal(
                str(ln.get("debit") or 0)
            )
            credit = Decimal(
                str(ln.get("credit") or 0)
            )
            if debit > 0 and credit > 0:
                raise ValueError(
                    "Line cannot have both debit and credit"
                )
            if (debit + credit) <= 0:
                raise ValueError(
                    "Line amount must be greater than zero"
                )
            total_debit += debit
            total_credit += credit
            acc = db.query(ChartOfAccount).filter(
                ChartOfAccount.id == acc_id
            ).first()
            if not acc:
                raise ValueError(
                    f"Account {acc_id} not found"
                )
            if (
                not acc.allow_posting
                or acc.is_group
            ):
                raise ValueError(
                    f"Account {acc_id} is not a posting ledger"
                )
        if abs(total_debit - total_credit) > Decimal("0.01"):
            raise ValueError(
                "Total debit must equal total credit"
            )
        # ---------------------------------------------------
        # Update Journal Header
        # ---------------------------------------------------
        journal.date = datetime.strptime(
            payload["date"],
            "%Y-%m-%d"
        ).date()
        journal.description = (
            payload.get("narration") or ""
        )
        journal.reference_id = (
            payload.get("reference") or ""
        )
        journal.fiscal_period_id = payload.get(
            "fiscal_period_id"
        )
        journal.company_id = int(
            payload.get("company_key")
        )
        # ---------------------------------------------------
        # Remove Existing Lines
        # ---------------------------------------------------
        db.query(JournalLine).filter(
            JournalLine.journal_id == journal.id
        ).delete()
        db.flush()
        # ---------------------------------------------------
        # Add Updated Lines
        # ---------------------------------------------------
        for ln in lines:
            db.add(
                JournalLine(
                    journal_id=journal.id,
                    account_id=ln.get(
                        "account_id"
                    ),
                    debit=Decimal(
                        str(ln.get("debit") or 0)
                    ),
                    credit=Decimal(
                        str(ln.get("credit") or 0)
                    ),
                    line_description=ln.get(
                        "line_narration"
                    ) or "",
                    fiscal_period_id=payload.get(
                        "fiscal_period_id"
                    ),
                )
            )
        db.commit()
        db.refresh(journal)
        return {
            "id": journal.id,
            "voucher_number": journal.voucher_number,
            "voucher_type": journal.voucher_type,
            "status": "draft",
            "message": "Journal voucher updated successfully"
        }
    except ValueError as e:
        db.rollback()
        logger.error(
            f"Manual journal update validation failed: {str(e)}"
        )
        raise HTTPException(
            400,
            detail=str(e)
        )
    except Exception as e:
        db.rollback()
        logger.exception(
            f"Manual journal update failed: {str(e)}"
        )
        raise HTTPException(
            400,
            detail=str(e)
        )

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


@router.post("/journals/manual", response_model=dict, status_code=201)
def create_manual_journal(
    payload: dict = Body(...),
    db: Session = Depends(get_db),
):
    """
    Create manual journal voucher.
    Creates voucher in DRAFT state.
    """
    try:
        required_fields = [
            "date",
            "narration",
            "lines"
        ]
        for field in required_fields:
            if field not in payload:
                raise ValueError(
                    f"Missing required field: {field}"
                )
        if not payload.get("fiscal_period_id"):
            raise ValueError(
                "Fiscal period is required"
            )
        if not payload.get("company_key"):
            raise ValueError(
                "Company key is required"
            )
        lines = payload.get("lines") or []
        if (
            not isinstance(lines, list)
            or len(lines) < 2
        ):
            raise ValueError(
                "At least two lines are required"
            )
        total_debit = Decimal("0")
        total_credit = Decimal("0")
        for ln in lines:
            acc_id = ln.get("account_id")
            if not acc_id:
                raise ValueError(
                    "Each line must have account_id"
                )
            debit = Decimal(
                str(ln.get("debit") or 0)
            )
            credit = Decimal(
                str(ln.get("credit") or 0)
            )
            if debit > 0 and credit > 0:
                raise ValueError(
                    "Line cannot have both debit and credit"
                )
            if (debit + credit) <= 0:
                raise ValueError(
                    "Line amount must be greater than zero"
                )
            total_debit += debit
            total_credit += credit
            acc = db.query(ChartOfAccount).filter(
                ChartOfAccount.id == acc_id
            ).first()
            if not acc:
                raise ValueError(
                    f"Account {acc_id} not found"
                )
            if (
                not acc.allow_posting
                or acc.is_group
            ):
                raise ValueError(
                    f"Account {acc_id} is not a posting ledger"
                )
        if abs(total_debit - total_credit) > Decimal("0.01"):
            raise ValueError(
                "Total debit must equal total credit"
            )
        # ---------------------------------------------------
        # Voucher Type
        # ---------------------------------------------------
        voucher_type = "JV"
        # ---------------------------------------------------
        # Generate Voucher Number
        # ---------------------------------------------------
        voucher_no = JournalService(db)._generate_voucher_number(
            voucher_type="JV",
            entry_date=datetime.strptime(
                payload["date"],
                "%Y-%m-%d"
            ).date()
        )
        # ---------------------------------------------------
        # Create Journal Entry
        # ---------------------------------------------------
        journal = JournalEntry(
            date=datetime.strptime(
                payload["date"],
                "%Y-%m-%d"
            ).date(),
            fiscal_period_id=payload.get(
                "fiscal_period_id"
            ),
            company_id=int(
                payload.get("company_key")
            ),
            description=payload.get(
                "narration"
            ) or "",
            reference_type="MANUAL_JOURNAL",
            reference_number=payload.get(
                "reference"
            ) or "",
            voucher_type=voucher_type,
            voucher_number=voucher_no,
            is_posted=False,
            is_system_generated=False,
        )
        db.add(journal)
        db.flush()
        # ---------------------------------------------------
        # Add Journal Lines
        # ---------------------------------------------------
        for ln in lines:
            db.add(
                JournalLine(
                    journal_id=journal.id,

                    account_id=ln.get(
                        "account_id"
                    ),

                    debit=Decimal(
                        str(ln.get("debit") or 0)
                    ),

                    credit=Decimal(
                        str(ln.get("credit") or 0)
                    ),

                    line_description=ln.get(
                        "line_narration"
                    ) or "",

                    fiscal_period_id=payload.get(
                        "fiscal_period_id"
                    ),
                )
            )
        db.flush()
        db.commit()
        db.refresh(journal)
        return {
            "id": journal.id,
            "voucher_number": journal.voucher_number,
            "voucher_type": journal.voucher_type,
            "status": "draft",
            "message": "Journal voucher created successfully"
        }
    except ValueError as e:
        db.rollback()
        logger.error(
            f"Manual journal validation failed: {str(e)}"
        )
        raise HTTPException(
            400,
            detail=str(e)
        )
    except Exception as e:
        db.rollback()
        logger.exception(
            f"Manual journal creation failed: {str(e)}"
        )
        raise HTTPException(
            400,
            detail=str(e)
        )


@router.post("/vouchers/payment", response_model=dict, status_code=status.HTTP_201_CREATED)
def create_manual_payment_voucher(
    payload: dict = Body(...),
    db: Session = Depends(get_db),
):
    """
    Create Manual Payment Voucher (Non-AP)

    Dr: Expense / Supplier / Ledger
    Cr: Cash / Bank

    Creates voucher in DRAFT state.
    """
    try:
        # --------------------------------------------------
        # Basic Payload Validation
        # --------------------------------------------------
        required_fields = {"date", "lines", "fiscal_period_id", "company_key"}

        missing = required_fields - set(payload.keys())
        if missing:
            raise ValueError(f"Missing required fields: {', '.join(missing)}")

        lines: list[dict] = payload.get("lines") or []

        if len(lines) < 2:
            raise ValueError("Payment voucher requires at least 2 lines")

        # --------------------------------------------------
        # Parse and Validate Amount + Lines
        # --------------------------------------------------
        total_debit = Decimal("0")
        total_credit = Decimal("0")
        debit_lines = []
        credit_lines = []

        for line in lines:
            try:
                debit = Decimal(str(line.get("debit") or 0))
                credit = Decimal(str(line.get("credit") or 0))
            except (TypeError, ValueError):
                raise ValueError("Invalid debit/credit amount format")

            total_debit += debit
            total_credit += credit

            if debit > 0:
                debit_lines.append(line)
            if credit > 0:
                credit_lines.append(line)

        if not debit_lines:
            raise ValueError("At least one debit line is required")
        if not credit_lines:
            raise ValueError("At least one credit line is required")

        if total_debit != total_credit:
            raise ValueError("Debit and Credit totals do not match")

        if total_debit <= 0:
            raise ValueError("Voucher amount must be positive")

        # --------------------------------------------------
        # Credit Account Validation (Cash/Bank)
        # --------------------------------------------------
        credit_line = credit_lines[0]  # Usually one credit line for payment
        cr_acc = (
            db.query(ChartOfAccount)
            .filter(ChartOfAccount.id == credit_line["account_id"])
            .first()
        )

        if not cr_acc:
            raise ValueError("Credit account not found")

        if (
            cr_acc.account_type.upper() != "ASSET"
            or cr_acc.is_group
            or not cr_acc.allow_posting
        ):
            raise ValueError("Credit account must be a valid posting Cash/Bank ledger")

        credit_account_name = (cr_acc.name or "").lower()
        if "cash" not in credit_account_name and "bank" not in credit_account_name:
            raise ValueError("Credit account must be a Cash or Bank ledger")

        # --------------------------------------------------
        # Debit Account Validation
        # --------------------------------------------------
        debit_line = debit_lines[0]  # Primary debit line for validation
        dr_acc = (
            db.query(ChartOfAccount)
            .filter(ChartOfAccount.id == debit_line["account_id"])
            .first()
        )

        if not dr_acc:
            raise ValueError("Debit account not found")

        if dr_acc.is_group or not dr_acc.allow_posting:
            raise ValueError("Debit account must be a valid posting ledger")

        if dr_acc.id == cr_acc.id:
            raise ValueError("Debit and Credit accounts cannot be the same")

        debit_account_name = (dr_acc.name or "").lower()
        if "cash" in debit_account_name or "bank" in debit_account_name:
            raise ValueError("Debit account cannot be Cash or Bank")

        # --------------------------------------------------
        # Determine Voucher Type
        # --------------------------------------------------
        voucher_type = "CASH_PAYMENT" if "cash" in credit_account_name else "BANK_PAYMENT"

        # --------------------------------------------------
        # Generate Voucher Number
        # --------------------------------------------------
        entry_date = datetime.strptime(payload["date"], "%Y-%m-%d").date()

        voucher_no = JournalService(db)._generate_voucher_number(
            voucher_type=voucher_type,
            entry_date=entry_date,
        )

        narration = payload.get("narration") or f"Being amount paid towards {dr_acc.name}"

        # --------------------------------------------------
        # Create Journal Entry
        # --------------------------------------------------
        journal = JournalEntry(
            date=entry_date,
            fiscal_period_id=payload["fiscal_period_id"],
            company_id=int(payload["company_key"]),
            description=narration,
            reference_type="MANUAL_PAYMENT",
            reference_number=voucher_no,
            voucher_type=voucher_type,
            voucher_number=voucher_no,
            is_system_generated=False,
            is_posted=False,
        )

        db.add(journal)
        db.flush()

        # --------------------------------------------------
        # Create Journal Lines
        # --------------------------------------------------
        for line in lines:
            jl = JournalLine(
                journal_id=journal.id,
                account_id=line["account_id"],
                debit=Decimal(str(line.get("debit") or 0)),
                credit=Decimal(str(line.get("credit") or 0)),
                line_description=line.get("line_narration") or "",
                fiscal_period_id=payload["fiscal_period_id"],
            )
            db.add(jl)

        db.commit()
        db.refresh(journal)

        return {
            "id": journal.id,
            "voucher_no": voucher_no,
            "voucher_number": voucher_no,
            "voucher_type": voucher_type,
            "status": "draft",
            "message": "Payment voucher created successfully",
        }

    except ValueError as e:
        db.rollback()
        logger.error(f"Manual payment voucher validation failed: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e),
        )

    except Exception as e:
        db.rollback()
        logger.exception(f"Manual payment voucher creation failed: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Internal server error while creating payment voucher",
        )

    
# --------------------------------------------------------------------------
# MANUAL CONTRA VOUCHER ENDPOINT
# --------------------------------------------------------------------------
@router.post("/vouchers/contra", response_model=dict, status_code=status.HTTP_201_CREATED)
def create_manual_contra_voucher(
    payload: dict = Body(...),
    db: Session = Depends(get_db),
):
    """
    Create Manual Contra Voucher (Cash/Bank Transfer)

    Dr: Cash/Bank (Receiving)
    Cr: Cash/Bank (Giving)

    Creates voucher in DRAFT state.
    """
    try:
        # --------------------------------------------------
        # Basic Payload Validation
        # --------------------------------------------------
        required_fields = {"date", "lines", "fiscal_period_id", "company_key"}

        missing = required_fields - set(payload.keys())
        if missing:
            raise ValueError(f"Missing required fields: {', '.join(missing)}")

        lines: list[dict] = payload.get("lines") or []

        if len(lines) < 2:
            raise ValueError("Contra voucher requires at least 2 lines")

        # --------------------------------------------------
        # Parse Lines & Validate Totals
        # --------------------------------------------------
        total_debit = Decimal("0")
        total_credit = Decimal("0")
        debit_lines = []
        credit_lines = []

        for line in lines:
            try:
                debit = Decimal(str(line.get("debit") or 0))
                credit = Decimal(str(line.get("credit") or 0))
            except (TypeError, ValueError):
                raise ValueError("Invalid debit/credit amount format")

            total_debit += debit
            total_credit += credit

            if debit > 0:
                debit_lines.append(line)
            if credit > 0:
                credit_lines.append(line)

        if not debit_lines or not credit_lines:
            raise ValueError("Contra voucher must have at least one debit and one credit line")

        if total_debit != total_credit:
            raise ValueError("Debit and Credit totals do not match")

        if total_debit <= 0:
            raise ValueError("Voucher amount must be positive")

        # --------------------------------------------------
        # Debit Account (Receiving - To Account)
        # --------------------------------------------------
        debit_line = debit_lines[0]
        to_acc = (
            db.query(ChartOfAccount)
            .filter(ChartOfAccount.id == debit_line["account_id"])
            .first()
        )

        # --------------------------------------------------
        # Credit Account (Giving - From Account)
        # --------------------------------------------------
        credit_line = credit_lines[0]
        from_acc = (
            db.query(ChartOfAccount)
            .filter(ChartOfAccount.id == credit_line["account_id"])
            .first()
        )

        if not to_acc:
            raise ValueError("Debit (To) account not found")
        if not from_acc:
            raise ValueError("Credit (From) account not found")

        # --------------------------------------------------
        # Validate Both Accounts
        # --------------------------------------------------
        for acc, acc_type in [(from_acc, "From"), (to_acc, "To")]:
            if (
                acc.account_type.upper() != "ASSET"
                or acc.is_group
                or not acc.allow_posting
            ):
                raise ValueError(f"{acc_type} account must be a valid posting Cash/Bank ledger")

            account_name = (acc.name or "").lower()
            if "cash" not in account_name and "bank" not in account_name:
                raise ValueError(f"{acc_type} account must be a Cash or Bank ledger")

        if from_acc.id == to_acc.id:
            raise ValueError("From and To accounts cannot be the same")

        # --------------------------------------------------
        # Voucher Details
        # --------------------------------------------------
        voucher_type = "CONTRA"
        entry_date = datetime.strptime(payload["date"], "%Y-%m-%d").date()

        voucher_no = JournalService(db)._generate_voucher_number(
            voucher_type=voucher_type,
            entry_date=entry_date,
        )

        narration = payload.get("narration") or f"Being amount transferred from {from_acc.name} to {to_acc.name}"

        # --------------------------------------------------
        # Create Journal Entry
        # --------------------------------------------------
        journal = JournalEntry(
            date=entry_date,
            fiscal_period_id=payload["fiscal_period_id"],
            company_id=int(payload["company_key"]),
            description=narration,
            reference_type="MANUAL_CONTRA",
            reference_number=voucher_no,
            voucher_type=voucher_type,
            voucher_number=voucher_no,
            is_system_generated=False,
            is_posted=False,
        )

        db.add(journal)
        db.flush()

        # --------------------------------------------------
        # Create Journal Lines
        # --------------------------------------------------
        for line in lines:
            jl = JournalLine(
                journal_id=journal.id,
                account_id=line["account_id"],
                debit=Decimal(str(line.get("debit") or 0)),
                credit=Decimal(str(line.get("credit") or 0)),
                line_description=line.get("line_narration") or "",
                fiscal_period_id=payload["fiscal_period_id"],
            )
            db.add(jl)

        db.commit()
        db.refresh(journal)

        return {
            "id": journal.id,
            "voucher_no": voucher_no,
            "voucher_number": voucher_no,
            "voucher_type": voucher_type,
            "status": "draft",
            "message": "Contra voucher created successfully",
        }

    except ValueError as e:
        db.rollback()
        logger.error(f"Manual contra voucher validation failed: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e),
        )

    except Exception as e:
        db.rollback()
        logger.exception(f"Manual contra voucher creation failed: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Internal server error while creating contra voucher",
        )


# ────────────────────────────────────────────────────────────────────────────  
# REVERSE JOURNAL ENTRY ENDPOINT
# ────────────────────────────────────────────────────────────────────────────
@router.post("/vouchers/{journal_id}/reverse-vouchers", response_model=dict, status_code=201)
def reverse_journal(
    journal_id: int,
    db: Session = Depends(get_db),
):
    """
    Create a reversing journal entry for an existing posted manual journal.
    
    Business Rules:
    - Original journal must be posted (is_posted=True)
    - Original journal must NOT be system-generated
    - Original journal must NOT already be a reversal (reference_number must not start with "REV-")
    - Creates new journal with debits & credits swapped
    - Auto-posts the new journal to GL
    
    Returns:
        {
            "id": new_journal_id,
            "reference": "REV-{old_id}-XXXX",
            "status": "posted",
            "message": "Reversing journal created",
            "reversed_journal_id": old_id
        }
    """
    try:
        # 1. Fetch original journal
        original = db.query(JournalEntry).filter_by(id=journal_id).first()
        if not original:
            raise HTTPException(404, f"Journal {journal_id} not found")
        
        # 2. Validate original journal eligibility
        if not original.is_posted:
            raise HTTPException(400, "Can only reverse posted journals")
        
        if original.is_system_generated:
            raise HTTPException(400, "Cannot reverse system-generated journals")
        
        if original.reference_number and original.reference_number.startswith("REV-"):
            raise HTTPException(400, "Cannot reverse an already reversed entry")
        
        if not original.lines or len(original.lines) == 0:
            raise HTTPException(400, f"Journal {journal_id} has no lines to reverse")
        
        # 3. Generate reversal reference
        random_suffix = ''.join(random.choices(string.ascii_uppercase + string.digits, k=4))
        
        # 4. Create reversal journal header
        reversal_journal = JournalEntry(
            date=datetime.utcnow().date(),
            description=f"Reversal of journal #{original.id}",
            reference_type="MANUAL",
            reference_number=f"REV-{original.id}-{random_suffix}",
            is_system_generated=False,
        )
        db.add(reversal_journal)
        db.flush()  # Get the ID
        
        # 5. Create reversed lines (swap debit ↔ credit)
        for orig_line in original.lines:
            reversal_line = JournalLine(
                journal_id=reversal_journal.id,
                account_id=orig_line.account_id,
                debit=orig_line.credit,      # Swap
                credit=orig_line.debit,      # Swap
                line_description=f"Rev - {orig_line.line_description or 'Line'}"
            )
            db.add(reversal_line)
        
        db.flush()
        
        # 6. Post reversal journal to GL
        posting_service = PostingService(db)
        post_result = posting_service.post_journal(
            journal_id=reversal_journal.id,
            user_id=0,
            user_name="system"
        )
        
        # 7. Commit
        db.commit()
        db.refresh(reversal_journal)
        
        logger.info(
            f"Journal reversal created: JRN-{original.id:06d} → JRN-{reversal_journal.id:06d} "
            f"({post_result.get('gl_count', 0)} GL entries)"
        )
        
        return {
            "id": reversal_journal.id,
            "reference": reversal_journal.reference_number,
            "status": "posted",
            "message": f"Reversing journal created and posted successfully",
            "reversed_journal_id": original.id,
            "gl_entries_created": post_result.get("gl_count", 0)
        }
    
    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        logger.error(f"Journal reversal failed: {str(e)}")
        raise HTTPException(400, detail=str(e))

# --------------------------------------------------------------------------
# View Voucher by Voucher Number (Full Details)
# --------------------------------------------------------------------------
@router.get("/vouchers/{voucher_number}", response_model=dict)
def view_voucher(
    voucher_number: str,
    db: Session = Depends(get_db),
):
    # Support both legacy (JRN-000009) and modern (RV/2026/0001, etc.) formats
    journal = db.query(JournalEntry).filter(JournalEntry.voucher_number == voucher_number).first()
    if not journal and voucher_number.startswith("JRN-"):
        # Try to parse as legacy style: JRN-000009 → id=9
        try:
            legacy_id = int(voucher_number.replace("JRN-", "").lstrip("0"))
            journal = db.query(JournalEntry).filter(JournalEntry.id == legacy_id).first()
        except Exception:
            pass
    if not journal:
        raise HTTPException(404, f"Voucher {voucher_number} not found")

    # 2. Fetch lines (with account info)
    lines = (
        db.query(JournalLine, ChartOfAccount)
        .join(ChartOfAccount, JournalLine.account_id == ChartOfAccount.id)
        .filter(JournalLine.journal_id == journal.id)
        .all()
    )

    # 3. Fetch GL entries
    gl_entries = (
        db.query(GeneralLedgerEntry, ChartOfAccount)
        .join(ChartOfAccount, GeneralLedgerEntry.account_id == ChartOfAccount.id)
        .filter(GeneralLedgerEntry.reference_number == voucher_number)
        .all()
    )

    # 4. Totals
    total_debit = sum(float(l[0].debit or 0) for l in lines)
    total_credit = sum(float(l[0].credit or 0) for l in lines)

    # 5. Audit info
    created_by = None
    if getattr(journal, 'created_by', None):
        user = db.query(User).filter(User.id == journal.created_by).first()
        created_by = user.username if user else str(journal.created_by)

    # 6. Response structure
    return {
        "voucher_number": journal.voucher_number,
        "voucher_type": journal.voucher_type if hasattr(journal, 'voucher_type') else journal.reference_type,
        "date": journal.date.isoformat() if journal.date else None,
        "status": "POSTED" if journal.is_posted else "DRAFT",
        "source": journal.reference_type or "Manual",
        "reference_number": getattr(journal, 'reference_number', None),
        "description": journal.description,
        "totals": {
            "debit": total_debit,
            "credit": total_credit,
        },
        "lines": [
            {
                "account_code": acc.code,
                "account_name": acc.name,
                "type": "DEBIT" if float(line.debit or 0) > 0 else "CREDIT",
                "amount": float(line.debit or line.credit or 0),
                "narration": line.line_description or ""
            }
            for line, acc in lines
        ],
        "gl_entries": [
            {
                "account": acc.name,
                "debit": float(gl.debit or 0),
                "credit": float(gl.credit or 0)
            }
            for gl, acc in gl_entries
        ],
        "audit": {
            "created_at": journal.created_at.isoformat() if getattr(journal, 'created_at', None) else None,
            "created_by": created_by,
            "posted_at": journal.posted_at.isoformat() if journal.posted_at else None,
        }
    }


# --------------------------------------------------------------------------
# Manual posting endpoint for draft vouchers
# --------------------------------------------------------------------------
@router.post("/vouchers/{voucher_number}/post", response_model=dict)
def post_voucher_endpoint(
    voucher_number: str,
    db: Session = Depends(get_db),
):
    journal = db.query(JournalEntry).filter(
        JournalEntry.voucher_number == voucher_number
    ).first()

    # Fallback for legacy JRN-XXXXXX format
    if not journal and voucher_number.startswith("JRN-"):
        try:
            legacy_id = int(voucher_number.replace("JRN-", "").lstrip("0"))
            journal = db.query(JournalEntry).filter(JournalEntry.id == legacy_id).first()
        except (ValueError, TypeError):
            pass

    if not journal:
        raise HTTPException(404, detail=f"Voucher {voucher_number} not found")

    # Rest remains the same...
    if journal.is_posted:
        raise HTTPException(400, detail="Voucher is already posted")

    if journal.is_system_generated:
        raise HTTPException(403, detail="Cannot manually post system-generated vouchers")

    try:
        posting_service = PostingService(db)
        result = posting_service.post_journal(
            journal_id=journal.id,
            user_id=0,
            user_name="manual_user"
        )

        db.commit()

        return {
            "voucher_number": voucher_number,
            "status": "posted",
            "posted_at": result["posted_at"],
            "gl_count": result["gl_count"],
            "message": "Voucher posted successfully to general ledger"
        }

    except HTTPException as e:
        db.rollback()
        raise e
    except Exception as e:
        db.rollback()
        logger.error(f"Failed to post voucher {voucher_number}: {str(e)}")
        raise HTTPException(400, detail=str(e))

# --------------------------------------------------------------------------
# MANUAL RECEIPT VOUCHER ENDPOINT (NON-AR)
# --------------------------------------------------------------------------
@router.post("/vouchers/receipt", response_model=dict, status_code=201)
def create_manual_receipt_voucher(
    payload: dict = Body(...),
    db: Session = Depends(get_db),
):
    """
    Manual Receipt Voucher

    Dr Cash/Bank
        Cr Ledger
    """

    try:

        # --------------------------------------------------
        # Validate Header
        # --------------------------------------------------

        required_fields = [
            "date",
            "lines"
        ]

        for field in required_fields:
            if field not in payload:
                raise ValueError(
                    f"Missing required field: {field}"
                )

        if not payload.get("fiscal_period_id"):
            raise ValueError(
                "Fiscal period is required"
            )

        if not payload.get("company_key"):
            raise ValueError(
                "Company key is required"
            )

        lines = payload.get("lines") or []

        if len(lines) < 2:
            raise ValueError(
                "Receipt voucher requires minimum 2 lines"
            )

        # --------------------------------------------------
        # Find Debit & Credit Line
        # --------------------------------------------------

        debit_line_data = next(
            (
                l for l in lines
                if float(l.get("debit", 0)) > 0
            ),
            None
        )

        credit_line_data = next(
            (
                l for l in lines
                if float(l.get("credit", 0)) > 0
            ),
            None
        )

        if not debit_line_data:
            raise ValueError(
                "Debit line not found"
            )

        if not credit_line_data:
            raise ValueError(
                "Credit line not found"
            )

        amount = Decimal(
            str(
                debit_line_data.get("debit", 0)
            )
        )

        if amount <= 0:
            raise ValueError(
                "Amount must be positive"
            )

        # --------------------------------------------------
        # Debit Account
        # --------------------------------------------------

        dr_acc = (
            db.query(ChartOfAccount)
            .filter(
                ChartOfAccount.id ==
                debit_line_data["account_id"]
            )
            .first()
        )

        if not dr_acc:
            raise ValueError(
                "Debit account not found"
            )

        if (
            dr_acc.account_type.upper() != "ASSET"
            or dr_acc.is_group
            or not dr_acc.allow_posting
        ):
            raise ValueError(
                "Debit account must be posting Cash/Bank ledger"
            )

        account_name = (
            dr_acc.name or ""
        ).lower()

        if (
            "cash" not in account_name
            and "bank" not in account_name
        ):
            raise ValueError(
                "Debit account must be Cash or Bank ledger"
            )

        # --------------------------------------------------
        # Credit Account
        # --------------------------------------------------

        cr_acc = (
            db.query(ChartOfAccount)
            .filter(
                ChartOfAccount.id ==
                credit_line_data["account_id"]
            )
            .first()
        )

        if not cr_acc:
            raise ValueError(
                "Credit account not found"
            )

        if (
            cr_acc.is_group
            or not cr_acc.allow_posting
        ):
            raise ValueError(
                "Credit account must be posting ledger"
            )

        if cr_acc.id == dr_acc.id:
            raise ValueError(
                "Debit and Credit account cannot be same"
            )

        if (
            "cash" in (cr_acc.name or "").lower()
            or
            "bank" in (cr_acc.name or "").lower()
        ):
            raise ValueError(
                "Credit account cannot be Cash/Bank"
            )

        # --------------------------------------------------
        # Voucher Type
        # --------------------------------------------------

        if "cash" in account_name:
            voucher_type = "CASH_RECEIPT"

        elif "bank" in account_name:
            voucher_type = "BANK_RECEIPT"

        else:
            raise ValueError(
                "Invalid receipt account"
            )

        voucher_no = (
            JournalService(db)
            ._generate_voucher_number(
                voucher_type=voucher_type,
                entry_date=datetime.strptime(
                    payload["date"],
                    "%Y-%m-%d"
                ).date()
            )
        )

        narration = (
            payload.get("narration")
            or f"Being amount received towards {cr_acc.name}"
        )

        # --------------------------------------------------
        # Create Journal
        # --------------------------------------------------

        journal = JournalEntry(
            date=datetime.strptime(
                payload["date"],
                "%Y-%m-%d"
            ).date(),

            fiscal_period_id=payload[
                "fiscal_period_id"
            ],

            company_id=int(
                payload["company_key"]
            ),

            description=narration,

            reference_type="MANUAL_RECEIPT",

            reference_number=voucher_no,

            voucher_type=voucher_type,

            voucher_number=voucher_no,

            is_system_generated=False,

            is_posted=False,
        )

        db.add(journal)
        db.flush()

        # --------------------------------------------------
        # Create Journal Lines
        # --------------------------------------------------

        total_debit = Decimal("0")
        total_credit = Decimal("0")

        for line in lines:

            debit = Decimal(
                str(line.get("debit", 0))
            )

            credit = Decimal(
                str(line.get("credit", 0))
            )

            total_debit += debit
            total_credit += credit

            jl = JournalLine(
                journal_id=journal.id,

                account_id=line["account_id"],

                debit=debit,

                credit=credit,

                line_description=line.get(
                    "line_narration"
                ) or "",

                fiscal_period_id=payload[
                    "fiscal_period_id"
                ],
            )

            db.add(jl)

        # --------------------------------------------------
        # Validate Balanced Voucher
        # --------------------------------------------------

        if total_debit != total_credit:
            raise ValueError(
                "Debit and Credit totals do not match"
            )

        db.commit()
        db.refresh(journal)

        return {
            "id": journal.id,
            "voucher_no": voucher_no,
            "voucher_number": voucher_no,
            "voucher_type": voucher_type,
            "status": "draft",
            "message": "Receipt voucher created successfully"
        }

    except ValueError as e:

        db.rollback()

        logger.error(
            f"Manual receipt voucher validation failed: {str(e)}"
        )

        raise HTTPException(
            status_code=400,
            detail=str(e)
        )

    except Exception as e:

        db.rollback()

        logger.exception(
            f"Manual receipt voucher creation failed: {str(e)}"
        )

        raise HTTPException(
            status_code=400,
            detail=str(e)
        )