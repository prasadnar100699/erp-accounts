# backend/app/services/accounting/posting_service.py
from decimal import Decimal
from typing import Optional, Dict
from datetime import datetime
from fastapi import HTTPException
from sqlalchemy.orm import Session
import logging

from app.models.accounting import (
    JournalEntry,
    JournalLine,
    GeneralLedgerEntry,
    ChartOfAccount
)

logger = logging.getLogger(__name__)


class PostingService:
    """
    Service for posting journal entries to the general ledger using the CURRENT session.
    
    Responsibilities:
    - Validate journal balance (Dr = Cr)
    - Check accounts are postable
    - Create GeneralLedgerEntry records for each journal line
    - Mark journal as posted
    - NO independent session — relies on outer transaction/commit
    
    Usage: Must be called inside an active transaction (e.g. with db.begin())
    """
    
    def __init__(self, db: Session):
        self.db = db

    def post_journal(self, journal_id: int, user_id: int = 0, user_name: str = "system") -> Dict[str, any]:
        """
        Post a journal entry to the general ledger using the CURRENT session.
        
        - Validates balance and account postability
        - Creates GL entries for each journal line
        - Marks journal as posted
        - Does NOT commit — outer transaction must commit
        
        Args:
            journal_id: ID of the journal to post
            user_id: ID of user/system who is posting (default 0)
            user_name: Name/email of poster (for logging)
            
        Returns:
            Dict with status, journal_id, gl_count, posted_at, reference
            
        Raises:
            HTTPException on validation failure or missing data
        """
        journal = self.db.query(JournalEntry).filter_by(id=journal_id).first()
        if not journal:
            raise HTTPException(404, f"Journal {journal_id} not found")

        if journal.is_posted:
            logger.info(f"Journal {journal_id} is already posted — skipping")
            return {
                "status": "already_posted",
                "journal_id": journal.id,
                "gl_count": 0,
                "posted_at": journal.posted_at.isoformat() if journal.posted_at else None,
                "reference": f"JRN-{journal.id:06d}"
            }

        # 1. Validate balance (debit must equal credit)
        total_debit = Decimal("0")
        total_credit = Decimal("0")

        if not journal.lines or len(journal.lines) == 0:
            raise HTTPException(400, f"Journal {journal_id} has no lines")

        for line in journal.lines:
            total_debit += line.debit or Decimal("0")
            total_credit += line.credit or Decimal("0")

            # Safety: prevent posting to non-postable accounts
            acc = self.db.query(ChartOfAccount).get(line.account_id)
            if not acc:
                raise HTTPException(400, f"Account ID {line.account_id} not found in journal line {line.id}")
            if not acc.allow_posting:
                raise HTTPException(
                    400,
                    f"Cannot post to non-postable account {acc.code} ({acc.name}) in journal {journal_id}"
                )

        # Allow small rounding difference (e.g. due to Decimal precision)
        if abs(total_debit - total_credit) > Decimal("0.01"):
            raise HTTPException(
                400,
                f"Unbalanced journal {journal_id}: Debit {total_debit} ≠ Credit {total_credit}"
            )

        # 2. Create GL entries
        gl_count = 0
        posting_date = datetime.utcnow()

        for line in journal.lines:
            # Only create GL if there's actual debit or credit
            if (line.debit or Decimal("0")) > 0 or (line.credit or Decimal("0")) > 0:
                gl = GeneralLedgerEntry(
                    posting_date=posting_date,
                    account_id=line.account_id,
                    debit=line.debit or Decimal("0"),
                    credit=line.credit or Decimal("0"),
                    description=line.line_description or journal.description,
                    reference_type=journal.reference_type or "MANUAL",
                    reference_id=journal.reference_id or journal.id,
                    reference_number=f"JRN-{journal.id:06d}",
                    journal_entry_id=journal.id,
                    posted_by=user_id,
                    created_at=posting_date,
                    # Optional: add company_id, branch_id, currency if needed from journal
                )
                self.db.add(gl)
                gl_count += 1

        # 3. Mark journal as posted
        journal.is_posted = True
        journal.posted_at = posting_date
        journal.posted_by = user_id

        logger.info(
            f"Journal {journal_id} prepared for GL posting. "
            f"Added {gl_count} GL entries. "
            f"Waiting for outer transaction commit. "
            f"Posted by: {user_name}"
        )

        return {
            "status": "posted",
            "journal_id": journal.id,
            "gl_count": gl_count,
            "posted_at": posting_date.isoformat(),
            "reference": f"JRN-{journal.id:06d}"
        }

    def check_duplicate_reference(
        self,
        reference_type: str,
        reference_id: int
    ) -> bool:
        """
        Check if a journal already exists for this reference.
        
        Args:
            reference_type: Type of reference (e.g. CUSTOMER_PAYMENT, SALES_INVOICE)
            reference_id: ID of the source document
            
        Returns:
            True if journal exists, False otherwise
        """
        existing = self.db.query(JournalEntry).filter(
            JournalEntry.reference_type == reference_type,
            JournalEntry.reference_id == reference_id
        ).first()
        return existing is not None

    def get_existing_journal(
        self,
        reference_type: str,
        reference_id: int
    ) -> Optional[JournalEntry]:
        """
        Get existing journal for a reference if it exists.
        
        Args:
            reference_type: Type of reference
            reference_id: ID of the source document
            
        Returns:
            JournalEntry object if exists, None otherwise
        """
        return self.db.query(JournalEntry).filter(
            JournalEntry.reference_type == reference_type,
            JournalEntry.reference_id == reference_id
        ).first()