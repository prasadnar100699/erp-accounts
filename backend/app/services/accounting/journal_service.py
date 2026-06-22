# backend/app/services/accounting/journal_service.py
"""
Service for automatic journal entry creation from business events.

This service handles:
- Creating journal entries from sales, purchases, payments, and expenses
- Creating journal lines with proper account mappings
- Auto-posting system-generated journals
- Preventing duplicate journals for the same reference

Flow:
  Business Event → JournalService.create_and_post_journal()
    ↓
  Create JournalEntry (system_generated=True)
    ↓
  Create JournalLines (with proper account mappings)
    ↓
  PostingService.post_journal() (auto-post)
    ↓
  GeneralLedgerEntry records created
"""

from decimal import Decimal
from typing import List, Dict, Optional, Any
from datetime import date, datetime
from sqlalchemy.orm import Session
from sqlalchemy import func

from app.models.accounting import JournalEntry, JournalLine as JournalLineModel, ChartOfAccount, AccountingEventMapping
from app.models.accounting.payment_mode import PaymentMode
from app.services.accounting.posting_service import PostingService
import logging

logger = logging.getLogger(__name__)


class JournalService:
    """
    Service for creating and posting journal entries automatically from business events.
    """
    
    def __init__(self, db: Session):
        self.db = db
        self.posting_service = PostingService(db)

    # ─────────────────────────────────────────────────────────────────────
    # Core Methods
    # ─────────────────────────────────────────────────────────────────────

    def create_and_post_journal(
        self,
        date: date,
        reference_type: str,
        reference_id: int,
        description: str,
        lines: List[Dict[str, Any]],
        auto_post: bool = True,
        created_by: int = 0
    ) -> Dict[str, Any]:
        """
        Create a journal entry with lines and optionally post it.
        
        This is the main entry point for system-generated journals.
        
        Args:
            date: Journal entry date
            reference_type: Type of source (SALES_INVOICE, PURCHASE_BILL, etc.)
            reference_id: ID of source document
            description: Journal description
            lines: List of dicts with account_id, debit, credit, (optional description)
            auto_post: If True, immediately post the journal
            created_by: User ID (0 for system)
            
        Returns:
            Dict with status, journal_id, gl_count, posted info
            
        Example:
            lines = [
                {"account_id": 1110, "debit": 5000},    # Dr Cash
                {"account_id": 4000, "credit": 5000}    # Cr Sales Revenue
            ]
            result = service.create_and_post_journal(
                date=date.today(),
                reference_type="SALES_INVOICE",
                reference_id=123,
                description="Sale Invoice #123 - John Doe",
                lines=lines,
                auto_post=True
            )
        """
        
        # 1. Check for duplicates
        if self.posting_service.check_duplicate_reference(reference_type, reference_id):
            logger.warning(
                f"Journal already exists for {reference_type}#{reference_id}. Skipping."
            )
            existing = self.posting_service.get_existing_journal(reference_type, reference_id)
            return {
                "status": "skipped",
                "reason": "duplicate",
                "journal_id": existing.id if existing else None,
                "is_posted": existing.is_posted if existing else None
            }
        
        # 2. Validate lines
        if not lines or len(lines) < 2:
            raise ValueError("Journal must have at least 2 lines (one debit, one credit)")
        
        # 3. Create journal entry
        try:
            journal = JournalEntry(
                date=date,
                description=description,
                reference_type=reference_type,
                reference_id=reference_id,
                is_system_generated=True,  # Auto-created
                is_posted=False,
                currency="INR"
            )
            self.db.add(journal)
            self.db.flush()  # Get journal ID

            # 4. Create journal lines
            for line_data in lines:
                line = JournalLineModel(
                    journal_id=journal.id,
                    account_id=line_data["account_id"],
                    debit=Decimal(str(line_data.get("debit", 0))),
                    credit=Decimal(str(line_data.get("credit", 0))),
                    line_description=line_data.get("description", "")
                )
                self.db.add(line)
            
            self.db.commit()
            
            logger.info(
                f"Journal {journal.id} created for {reference_type}#{reference_id} "
                f"with {len(lines)} lines"
            )
            
            # 5. Auto-post if requested
            if auto_post:
                try:
                    result = self.posting_service.post_journal(
                        journal_id=journal.id,
                        user_id=created_by,
                        user_name="system"
                    )
                    logger.info(f"Journal {journal.id} auto-posted successfully")
                    return {
                        "status": "created_and_posted",
                        "journal_id": journal.id,
                        "gl_count": result.get("gl_count", 0),
                        "posted_at": result.get("posted_at"),
                        "reference": result.get("reference")
                    }
                except Exception as e:
                    logger.error(f"Failed to auto-post journal {journal.id}: {str(e)}")
                    return {
                        "status": "created_but_failed_to_post",
                        "journal_id": journal.id,
                        "error": str(e)
                    }
            else:
                return {
                    "status": "created",
                    "journal_id": journal.id,
                    "lines_count": len(lines),
                    "is_posted": False
                }
                
        except Exception as e:
            self.db.rollback()
            logger.error(f"Error creating journal: {str(e)}")
            raise

    # ─────────────────────────────────────────────────────────────────────
    # Event-Specific Journal Creation Methods
    # ─────────────────────────────────────────────────────────────────────

    def create_sales_invoice_journal(
        self,
        invoice_id: int,
        invoice_no: str,
        invoice_date: date,
        client_name: str,
        invoice_amount: Decimal,
        tax_amount: Decimal = Decimal("0"),
        ar_account_id: int = None,
        revenue_account_id: int = None,
        tax_account_id: int = None,
        auto_post: bool = True
    ) -> Dict[str, Any]:
        """
        Create journal for sales invoice.
        
        Dr Accounts Receivable    (AR)
        Cr Sales Revenue          (Revenue)
        Cr Output Tax             (Tax Liability)
        
        First tries to use provided account IDs, then looks up AccountingEventMapping,
        finally falls back to account codes if no mapping is found.
        """
        
        # Get account IDs from mapping or parameters
        if not ar_account_id or not revenue_account_id:
            mapping = self._get_event_mapping("SALES_INVOICE")
            if mapping:
                ar_account_id = ar_account_id or mapping.debit_account_id
                revenue_account_id = revenue_account_id or mapping.credit_account_id
                tax_account_id = tax_account_id or mapping.tertiary_account_id
            else:
                # Fallback to legacy codes if no mapping found
                ar_account_id = ar_account_id or self._get_account_id_by_code("1100")
                revenue_account_id = revenue_account_id or self._get_account_id_by_code("4000")
                tax_account_id = tax_account_id or self._get_account_id_by_code("2130")
        
        lines = [
            {"account_id": ar_account_id, "debit": invoice_amount + tax_amount, "description": f"AR - {client_name}"},
            {"account_id": revenue_account_id, "credit": invoice_amount, "description": f"Sales Revenue - Invoice #{invoice_no}"},
        ]
        
        if tax_amount > 0 and tax_account_id:
            lines.append({
                "account_id": tax_account_id,
                "credit": tax_amount,
                "description": f"Output Tax - Invoice #{invoice_no}"
            })
        
        return self.create_and_post_journal(
            date=invoice_date,
            reference_type="SALES_INVOICE",
            reference_id=invoice_id,
            description=f"Sales Invoice #{invoice_no} - {client_name}",
            lines=lines,
            auto_post=auto_post
        )

    def create_purchase_invoice_journal(
        self,
        purchase_id: int,
        purchase_no: str,
        purchase_date: date,
        supplier_name: str,
        purchase_amount: Decimal,
        tax_amount: Decimal = Decimal("0"),
        expense_account_id: int = None,
        ap_account_id: int = None,
        tax_account_id: int = None,
        auto_post: bool = True
    ) -> Dict[str, Any]:
        """
        Create journal for purchase invoice.
        
        Dr Inventory/Expense      (Expense)
        Dr Input Tax              (ITC/Tax)
        Cr Accounts Payable       (AP)
        
        First tries to use provided account IDs, then looks up AccountingEventMapping,
        finally falls back to account codes if no mapping is found.
        """
        
        # Get account IDs from mapping or parameters
        if not expense_account_id or not ap_account_id:
            mapping = self._get_event_mapping("PURCHASE_INVOICE")
            if mapping:
                expense_account_id = expense_account_id or mapping.debit_account_id
                ap_account_id = ap_account_id or mapping.credit_account_id
                tax_account_id = tax_account_id or mapping.tertiary_account_id
            else:
                # Fallback to legacy codes if no mapping found
                expense_account_id = expense_account_id or self._get_account_id_by_code("5100")
                ap_account_id = ap_account_id or self._get_account_id_by_code("2100")
                tax_account_id = tax_account_id or self._get_account_id_by_code("1230")
        
        lines = [
            {"account_id": expense_account_id, "debit": purchase_amount, "description": f"Purchase - {supplier_name}"},
            {"account_id": ap_account_id, "credit": purchase_amount + tax_amount, "description": f"AP - {supplier_name}"},
        ]
        
        if tax_amount > 0 and tax_account_id:
            lines.insert(1, {
                "account_id": tax_account_id,
                "debit": tax_amount,
                "description": f"Input Tax - PO #{purchase_no}"
            })
        
        return self.create_and_post_journal(
            date=purchase_date,
            reference_type="PURCHASE_INVOICE",
            reference_id=purchase_id,
            description=f"Purchase Invoice #{purchase_no} - {supplier_name}",
            lines=lines,
            auto_post=auto_post
        )

    def create_customer_payment_journal(
        self,
        payment_id: int,
        receipt_no: str,
        payment_date: date,
        client_name: str,
        payment_amount: Decimal,
        payment_mode: str = "CASH",
        bank_account_id: int = None,
        ar_account_id: int = None,
        auto_post: bool = True
    ) -> Dict[str, Any]:
        """
        Create journal for customer payment/receipt.
        
        Dr Cash/Bank              (Bank)
        Cr Accounts Receivable    (AR)
        
        Uses payment mode to determine the bank/cash account via PaymentMode.ledger_account_id,
        falls back to provided ID or account code if needed.
        """
        
        # Get or resolve the bank account ID from payment mode
        if not bank_account_id:
            payment_mode_obj = self.db.query(PaymentMode).filter(
                PaymentMode.name.ilike(f"%{payment_mode.replace('_', ' ')}%")
            ).first()
            
            if payment_mode_obj and payment_mode_obj.ledger_account_id:
                bank_account_id = payment_mode_obj.ledger_account_id
            else:
                # Fallback to legacy code
                bank_account_id = self._get_account_id_by_code("1110")
        
        # Get AR account from mapping or fallback
        if not ar_account_id:
            mapping = self._get_event_mapping("CUSTOMER_PAYMENT")
            if mapping:
                ar_account_id = mapping.credit_account_id
            else:
                ar_account_id = self._get_account_id_by_code("1100")
        
        lines = [
            {"account_id": bank_account_id, "debit": payment_amount, "description": f"{payment_mode} Receipt - {client_name}"},
            {"account_id": ar_account_id, "credit": payment_amount, "description": f"Payment for AR - {client_name}"},
        ]
        
        return self.create_and_post_journal(
            date=payment_date,
            reference_type="CUSTOMER_PAYMENT",
            reference_id=payment_id,
            description=f"Customer Receipt #{receipt_no} - {client_name}",
            lines=lines,
            auto_post=auto_post
        )

    def create_supplier_payment_journal(
        self,
        payment_id: int,
        payment_no: str,
        payment_date: date,
        supplier_name: str,
        payment_amount: Decimal,
        payment_mode: str = "BANK_TRANSFER",
        bank_account_id: int = None,
        ap_account_id: int = None,
        auto_post: bool = True
    ) -> Dict[str, Any]:
        """
        Create journal for supplier payment.
        
        Dr Accounts Payable       (AP)
        Cr Bank/Cash              (Bank)
        
        Uses payment mode to determine the bank/cash account via PaymentMode.ledger_account_id,
        falls back to provided ID or account code if needed.
        """
        
        # Get or resolve the bank account ID from payment mode
        if not bank_account_id:
            payment_mode_obj = self.db.query(PaymentMode).filter(
                PaymentMode.name.ilike(f"%{payment_mode.replace('_', ' ')}%")
            ).first()
            
            if payment_mode_obj and payment_mode_obj.ledger_account_id:
                bank_account_id = payment_mode_obj.ledger_account_id
            else:
                # Fallback to legacy code
                bank_account_id = self._get_account_id_by_code("1110")
        
        # Get AP account from mapping or fallback
        if not ap_account_id:
            mapping = self._get_event_mapping("SUPPLIER_PAYMENT")
            if mapping:
                ap_account_id = mapping.debit_account_id
            else:
                ap_account_id = self._get_account_id_by_code("2100")
        
        lines = [
            {"account_id": ap_account_id, "debit": payment_amount, "description": f"Payment to {supplier_name}"},
            {"account_id": bank_account_id, "credit": payment_amount, "description": f"{payment_mode} - {supplier_name}"},
        ]
        
        return self.create_and_post_journal(
            date=payment_date,
            reference_type="SUPPLIER_PAYMENT",
            reference_id=payment_id,
            description=f"Supplier Payment #{payment_no} - {supplier_name}",
            lines=lines,
            auto_post=auto_post
        )

    def create_expense_journal(
        self,
        expense_id: int,
        expense_no: str,
        expense_date: date,
        description: str,
        expense_amount: Decimal,
        expense_account_id: int = None,
        bank_account_id: int = None,
        auto_post: bool = True
    ) -> Dict[str, Any]:
        """
        Create journal for expense.
        
        Dr Expense                (Expense)
        Cr Bank/Cash              (Bank)
        
        First tries to use provided account IDs, then looks up AccountingEventMapping,
        finally falls back to account codes if no mapping is found.
        """
        
        # Get account IDs from mapping or parameters
        if not expense_account_id or not bank_account_id:
            mapping = self._get_event_mapping("EXPENSE")
            if mapping:
                expense_account_id = expense_account_id or mapping.debit_account_id
                bank_account_id = bank_account_id or mapping.credit_account_id
            else:
                # Fallback to legacy codes if no mapping found
                expense_account_id = expense_account_id or self._get_account_id_by_code("5100")
                bank_account_id = bank_account_id or self._get_account_id_by_code("1110")
        
        lines = [
            {"account_id": expense_account_id, "debit": expense_amount, "description": description},
            {"account_id": bank_account_id, "credit": expense_amount, "description": f"Expense #{expense_no}"},
        ]
        
        return self.create_and_post_journal(
            date=expense_date,
            reference_type="EXPENSE",
            reference_id=expense_id,
            description=f"Expense #{expense_no} - {description}",
            lines=lines,
            auto_post=auto_post
        )

    # ─────────────────────────────────────────────────────────────────────
    # Helper Methods
    # ─────────────────────────────────────────────────────────────────────

    def _get_event_mapping(self, event_type: str) -> Optional[AccountingEventMapping]:
        """
        Look up AccountingEventMapping for the given event type.
        
        Args:
            event_type: e.g., SALES_INVOICE, PURCHASE_INVOICE, CUSTOMER_PAYMENT, etc.
            
        Returns:
            AccountingEventMapping object if found and active, None otherwise
        """
        mapping = self.db.query(AccountingEventMapping).filter(
            AccountingEventMapping.event_type == event_type.upper(),
            AccountingEventMapping.is_active == True
        ).first()
        
        if not mapping:
            logger.warning(f"No active mapping found for event type: {event_type}")
        
        return mapping

    def _get_account_id_by_code(self, code: str) -> int:
        """
        Get account ID by code (legacy fallback method).
        
        This is used as a fallback when no EventMapping is found.
        In production, all accounts should be configured via EventMapping.
        """
        acc = self.db.query(ChartOfAccount).filter_by(code=code).first()
        if not acc:
            logger.warning(f"Account with code {code} not found (falling back to legacy method)")
            return None
        return acc.id

    def get_journal_details(self, journal_id: int) -> Dict[str, Any]:
        """Get full details of a journal entry with all lines."""
        journal = self.db.query(JournalEntry).filter_by(id=journal_id).first()
        if not journal:
            return None
        
        return {
            "id": journal.id,
            "date": journal.date.isoformat(),
            "description": journal.description,
            "reference_type": journal.reference_type,
            "reference_id": journal.reference_id,
            "is_posted": journal.is_posted,
            "is_system_generated": journal.is_system_generated,
            "posted_at": journal.posted_at.isoformat() if journal.posted_at else None,
            "lines": [
                {
                    "id": line.id,
                    "account_id": line.account_id,
                    "account_code": line.account.code if line.account else None,
                    "account_name": line.account.name if line.account else None,
                    "debit": float(line.debit),
                    "credit": float(line.credit),
                    "description": line.line_description
                }
                for line in journal.lines
            ]
        }
