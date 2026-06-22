# backend/app/services/accounting/posting_engine.py
"""
Event-Driven Posting Engine

Core service that processes accounting events and automatically creates and posts journals.

Flow:
1. Receive event payload (event_type, reference_id, amount, event_data, etc.)
2. Load accounting_event configuration
3. Load accounting_event_mapping_lines (all accounts for this event)
4. Create journal entry with all dimensions
5. Create journal lines for each mapping line
6. Post journal to general ledger

This service is fully configurable via database - no hardcoded accounts.
"""

from decimal import Decimal
from typing import List, Dict, Optional, Any
from datetime import date, datetime
from sqlalchemy.orm import Session
from sqlalchemy import func

from app.models.accounting import (
    JournalEntry,
    JournalLine,
    GeneralLedgerEntry,
    ChartOfAccount,
    AccountingEvent,
    AccountingEventMappingLine,
)
from app.models.accounting.payment_mode import PaymentMode
import logging

logger = logging.getLogger(__name__)


class PostingEngine:
    """
    Event-driven posting engine for automatic journal creation and GL posting.
    
    Supports unlimited accounts per event with full multi-company, multi-branch,
    and multi-currency capabilities.
    """
    
    def __init__(self, db: Session):
        self.db = db
    
    # ─────────────────────────────────────────────────────────────────────
    # Main Entry Point
    # ─────────────────────────────────────────────────────────────────────
    
    def post_event(
        self,
        event_type: str,
        reference_id: int,
        reference_number: str,
        company_id: Optional[int] = None,
        branch_id: Optional[int] = None,
        currency: str = "INR",
        exchange_rate: Decimal = Decimal("1"),
        amount: Decimal = Decimal("0"),
        event_data: Optional[Dict[str, Any]] = None,
        description: str = "",
        auto_post: bool = True,
        created_by: int = 0
    ) -> Dict[str, Any]:
        """
        Post an accounting event to create and post journals.
        
        Args:
            event_type: Event code (e.g., SALES_INVOICE, PURCHASE_INVOICE)
            reference_id: ID of source document
            reference_number: Number of source document (e.g., INV-001)
            company_id: Company dimension (for multi-company)
            branch_id: Branch dimension (for multi-branch)
            currency: Transaction currency code
            exchange_rate: Exchange rate if different from base
            amount: Primary amount for event
            event_data: Additional event data (client_id, tax_amount, etc.)
            description: Journal description
            auto_post: If True, immediately post to GL
            created_by: User ID who triggered posting
            
        Returns:
            Result dict with status, journal_id, gl_count, errors
            
        Raises:
            ValueError: If event type doesn't exist or parameters invalid
        """
        
        event_data = event_data or {}
        logger.info(f"Processing event {event_type}#{reference_id}")
        
        try:
            # 1. Load event configuration
            event = self._load_accounting_event(event_type)
            if not event:
                raise ValueError(f"Accounting event not found: {event_type}")
            
            # 2. Check for duplicates
            existing_journal = self._check_duplicate_journal(event_type, reference_id)
            if existing_journal:
                logger.warning(f"Journal already exists for {event_type}#{reference_id}")
                return {
                    "status": "skipped",
                    "reason": "duplicate",
                    "journal_id": existing_journal.id,
                    "is_posted": existing_journal.is_posted
                }
            
            # 3. Create journal entry
            journal = JournalEntry(
                date=date.today(),
                description=description or f"{event.event_name} - {reference_number}",
                company_id=company_id,
                branch_id=branch_id,
                currency=currency,
                exchange_rate=exchange_rate,
                reference_type=event_type,
                reference_id=reference_id,
                reference_number=reference_number,
                is_system_generated=True,
                is_posted=False,
                created_at=datetime.utcnow()
            )
            self.db.add(journal)
            self.db.flush()  # Get journal ID
            
            # 4. Load event mapping lines
            mapping_lines = self._load_event_mapping_lines(event.id)
            if not mapping_lines:
                raise ValueError(f"No mapping lines configured for event {event_type}")
            
            # 5. Create journal lines from mapping
            line_count = 0
            for mapping_line in mapping_lines:
                # Determine amount for this line
                line_amount = self._calculate_line_amount(mapping_line, amount, event_data)
                
                if line_amount <= 0:
                    continue  # Skip zero-amount lines
                
                # Create journal line
                journal_line = JournalLine(
                    journal_id=journal.id,
                    account_id=mapping_line.account_id,
                    debit=line_amount if mapping_line.entry_type.value == "DEBIT" else Decimal("0"),
                    credit=line_amount if mapping_line.entry_type.value == "CREDIT" else Decimal("0"),
                    line_description=f"{mapping_line.account.code} - {mapping_line.account.name}"
                )
                self.db.add(journal_line)
                line_count += 1
            
            if line_count < 2:
                raise ValueError("Journal must have at least 2 lines (one debit, one credit)")
            
            self.db.commit()
            logger.info(f"Journal {journal.id} created with {line_count} lines for {event_type}#{reference_id}")
            
            # 6. Post journal to GL if requested
            if auto_post:
                result = self._post_journal_to_gl(
                    journal_id=journal.id,
                    company_id=company_id,
                    branch_id=branch_id,
                    currency=currency,
                    exchange_rate=exchange_rate,
                    user_id=created_by
                )
                
                return {
                    "status": "created_and_posted",
                    "journal_id": journal.id,
                    "line_count": line_count,
                    "gl_count": result.get("gl_count", 0),
                    "posted_at": result.get("posted_at"),
                }
            else:
                return {
                    "status": "created",
                    "journal_id": journal.id,
                    "line_count": line_count,
                    "is_posted": False
                }
                
        except Exception as e:
            self.db.rollback()
            logger.error(f"Error posting event {event_type}: {str(e)}")
            return {
                "status": "error",
                "error": str(e)
            }
    
    # ─────────────────────────────────────────────────────────────────────
    # Helper Methods
    # ─────────────────────────────────────────────────────────────────────
    
    def _load_accounting_event(self, event_code: str) -> Optional[AccountingEvent]:
        """Load accounting event from database."""
        return self.db.query(AccountingEvent).filter(
            AccountingEvent.event_code == event_code.upper(),
            AccountingEvent.is_active == True
        ).first()
    
    def _load_event_mapping_lines(self, event_id: int) -> List[AccountingEventMappingLine]:
        """Load all mapping lines for an event, ordered by sequence."""
        return self.db.query(AccountingEventMappingLine).filter(
            AccountingEventMappingLine.event_id == event_id
        ).order_by(AccountingEventMappingLine.sequence).all()
    
    def _check_duplicate_journal(self, event_type: str, reference_id: int) -> Optional[JournalEntry]:
        """Check if journal already exists for this reference."""
        return self.db.query(JournalEntry).filter(
            JournalEntry.reference_type == event_type,
            JournalEntry.reference_id == reference_id
        ).first()
    
    def _calculate_line_amount(
        self,
        mapping_line: AccountingEventMappingLine,
        base_amount: Decimal,
        event_data: Dict[str, Any]
    ) -> Decimal:
        """
        Calculate amount for a line based on source_field.
        
        If source_field is set, use that value from event_data.
        Otherwise, use base_amount.
        """
        if mapping_line.source_field and mapping_line.source_field in event_data:
            amount = event_data[mapping_line.source_field]
            return Decimal(str(amount)) if amount else Decimal("0")
        else:
            return base_amount
    
    def _post_journal_to_gl(
        self,
        journal_id: int,
        company_id: Optional[int],
        branch_id: Optional[int],
        currency: str,
        exchange_rate: Decimal,
        user_id: int
    ) -> Dict[str, Any]:
        """
        Post a journal entry to the general ledger.
        
        Creates GeneralLedgerEntry records for each JournalLine.
        """
        
        journal = self.db.query(JournalEntry).filter(JournalEntry.id == journal_id).first()
        if not journal:
            raise ValueError(f"Journal {journal_id} not found")
        
        # Validate journal
        total_debit = Decimal("0")
        total_credit = Decimal("0")
        
        for line in journal.lines:
            total_debit += line.debit
            total_credit += line.credit
        
        # Must balance
        if total_debit != total_credit:
            raise ValueError(
                f"Journal {journal_id} does not balance: "
                f"debit {total_debit} != credit {total_credit}"
            )
        
        # Create GL entries
        gl_count = 0
        posting_date = datetime.utcnow()
        
        for line in journal.lines:
            # Debit entry
            if line.debit > 0:
                gl_entry = GeneralLedgerEntry(
                    posting_date=posting_date,
                    account_id=line.account_id,
                    debit=line.debit,
                    credit=Decimal("0"),
                    company_id=company_id,
                    branch_id=branch_id,
                    currency=currency,
                    exchange_rate=exchange_rate,
                    reference_type=journal.reference_type,
                    reference_id=journal.reference_id,
                    reference_number=journal.reference_number or "",
                    description=journal.description,
                    journal_entry_id=journal.id,
                    posted_by=user_id,
                    created_at=posting_date
                )
                self.db.add(gl_entry)
                gl_count += 1
            
            # Credit entry
            if line.credit > 0:
                gl_entry = GeneralLedgerEntry(
                    posting_date=posting_date,
                    account_id=line.account_id,
                    debit=Decimal("0"),
                    credit=line.credit,
                    company_id=company_id,
                    branch_id=branch_id,
                    currency=currency,
                    exchange_rate=exchange_rate,
                    reference_type=journal.reference_type,
                    reference_id=journal.reference_id,
                    reference_number=journal.reference_number or "",
                    description=journal.description,
                    journal_entry_id=journal.id,
                    posted_by=user_id,
                    created_at=posting_date
                )
                self.db.add(gl_entry)
                gl_count += 1
        
        # Mark journal as posted
        journal.is_posted = True
        journal.posted_at = posting_date
        journal.posted_by = user_id
        
        self.db.commit()
        logger.info(f"Journal {journal_id} posted to GL with {gl_count} entries")
        
        return {
            "status": "posted",
            "journal_id": journal_id,
            "gl_count": gl_count,
            "posted_at": posting_date.isoformat()
        }
