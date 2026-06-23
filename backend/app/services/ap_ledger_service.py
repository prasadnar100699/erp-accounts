# backend/app/services/ap_ledger_service.py
"""
AP Ledger Service - Manages AP ledger entries, allocations, and supplier account balances.
Mirrors ARService but for supplier payments (opposite debit/credit logic).

This service is called FROM existing AP payment logic, NOT a replacement.
"""

import logging
from typing import Optional, Dict, Any
from decimal import Decimal
from datetime import date, datetime
from sqlalchemy.orm import Session
from sqlalchemy import func, text

# Models
from app.models.ap.ap_ledger import APLedger, APLedgerSourceType
from app.services.fiscal_period_helper import get_current_fiscal_period_id
from app.models.ap.ap_receipt_allocation import APReceiptAllocation
from app.models.ap.ap_supplier_account import APSupplierAccount
from app.models.ap.ap_payment import APPayment

logger = logging.getLogger(__name__)


class APLedgerService:
    """Service to manage AP ledger operations."""
    
    def __init__(self, db: Session):
        self.db = db

    # ────────────────────────────────────────────────────────────────
    # RECEIPT NUMBER GENERATION
    # ────────────────────────────────────────────────────────────────
    
    def generate_receipt_no(self) -> str:
        """
        Generate a unique AP receipt number.
        Format: AP-REC-YYYY-NNNN (e.g., AP-REC-2026-0001)
        """
        today = date.today()
        year = today.year
        
        # Count existing receipts this year
        count = self.db.query(func.count(APPayment.id)).filter(
            func.year(APPayment.created_at) == year,
            APPayment.reference_no != None
        ).scalar() or 0
        
        receipt_no = f"AP-REC-{year}-{count + 1:04d}"
        return receipt_no

    # ────────────────────────────────────────────────────────────────
    # LEDGER ENTRY CREATION
    # ────────────────────────────────────────────────────────────────
    
    def create_invoice_ledger_entry(
        self,
        supplier_key: int,
        company_key: str,
        invoice_date: date,
        invoice_number: str,
        invoice_amount: Decimal,
        source_id: int  # payment_waiting_list.id
    ) -> APLedger:
        """
        Create CREDIT entry in ledger when invoice is recorded (Tally-standard).
        Credit = You OWE supplier (increases payable)
        Called once per invoice (when first encountered).
        """
        ledger_entry = APLedger(
            supplier_key=supplier_key,
            company_key=company_key,
            entry_date=invoice_date,
            particulars=f"Invoice {invoice_number}",
            description=f"Supplier invoice from payment",
            debit=Decimal("0"),
            credit=invoice_amount,      # ← YOU OWE
            source_type=APLedgerSourceType.INVOICE,
            source_id=source_id
        )
        self.db.add(ledger_entry)
        return ledger_entry

    def create_payment_ledger_entry(
        self,
        supplier_key: int,
        company_key: str,
        payment_date: date,
        payment_amount: Decimal,
        receipt_no: str,
        source_id: int,  # ap_payments.id
        bank_name: str = None,
        payment_mode: str = None
    ) -> APLedger:
        """
        Create DEBIT entry in ledger when payment is made (Tally-standard).
        Debit = You PAY supplier (decreases payable)
        """
        particulars = f"Payment {receipt_no} - {bank_name or 'Bank'}"
        description = f"Supplier payment completed on {payment_date} via {payment_mode or 'Bank'}"
        ledger_entry = APLedger(
            supplier_key=supplier_key,
            company_key=company_key,
            entry_date=payment_date,
            particulars=particulars,
            description=description,
            debit=payment_amount,      # ← YOU PAY
            credit=Decimal("0"),
            source_type=APLedgerSourceType.PAYMENT,
            source_id=source_id
        )
        self.db.add(ledger_entry)
        return ledger_entry

    # ────────────────────────────────────────────────────────────────
    # PAYMENT RECORDING (called when payment is created)
    # ────────────────────────────────────────────────────────────────
    
    def record_payment_in_ledger(
        self,
        payment_id: int,
        supplier_key: int,
        company_key: str,
        invoice_waiting_id: int,
        invoice_number: str,
        invoice_date: date,
        invoice_amount: Decimal,
        payment_amount: Decimal,
        payment_date: date
    ) -> Dict[str, Any]:
        """
        Record a payment in AP ledger with allocation.
        This is called from ap_service.create_payment() or complete_payment().
        
        Steps:
        1. Create DEBIT ledger entry for invoice (if not already created)
        2. Create CREDIT ledger entry for payment
        3. Create allocation record mapping payment to invoice
        4. Update supplier account with running balances
        5. Generate/update receipt number
        
        Parameters:
            payment_id: ID of the AP payment being created
            supplier_key: Supplier identifier
            company_key: Company identifier  
            invoice_waiting_id: Source invoice from payment_waiting_list
            invoice_number: Invoice number from supplier
            invoice_date: Date the invoice was issued
            invoice_amount: Original invoice amount
            payment_amount: Amount being paid
            payment_date: Date the payment is being made
        
        Returns:
            Dict with success status, receipt_no, payment_id, supplier_key, allocation_id
        """
        logger.info(f"🔷 STARTING LEDGER RECORDING: payment_id={payment_id}, supplier={supplier_key}, invoice={invoice_number}")
        print(f"[DEBUG] record_payment_in_ledger called: payment_id={payment_id}, supplier_key={supplier_key}, company_key={company_key}, payment_amount={payment_amount}")
        try:
            receipt_no = self.generate_receipt_no()
            logger.info(f"🔷 LEDGER: Starting record_payment - payment_id={payment_id}, supplier={supplier_key}, receipt={receipt_no}")
            
            # ── Step 1: Check/Create invoice ledger entry ──────────────────
            invoice_ledger = self.db.query(APLedger).filter(
                APLedger.supplier_key == supplier_key,
                APLedger.source_type == APLedgerSourceType.INVOICE,
                APLedger.source_id == invoice_waiting_id
            ).first()
            
            if not invoice_ledger:
                logger.info(f"🔷 LEDGER: Creating invoice entry for {invoice_number}")
                invoice_ledger = self.create_invoice_ledger_entry(
                    supplier_key=supplier_key,
                    company_key=company_key,
                    invoice_date=invoice_date,
                    invoice_number=invoice_number,
                    invoice_amount=invoice_amount,
                    source_id=invoice_waiting_id
                )
                self.db.flush()
                logger.info(f"✓ LEDGER: Invoice entry created (id={invoice_ledger.id})")
            else:
                logger.info(f"✓ LEDGER: Invoice entry already exists (id={invoice_ledger.id})")
            
            # ── Step 2: Create payment ledger entry ────────────────────────
            logger.info(f"🔷 LEDGER: Creating payment entry")
            # Extract bank_name and payment_mode if available
            bank_name = None
            payment_mode = None
            try:
                payment_obj = self.db.query(APPayment).filter(APPayment.id == payment_id).first()
                if payment_obj:
                    bank_name = getattr(payment_obj, 'bank_name', None)
                    payment_mode = getattr(payment_obj, 'payment_mode', None)
            except Exception:
                pass
            payment_ledger = self.create_payment_ledger_entry(
                supplier_key=supplier_key,
                company_key=company_key,
                payment_date=payment_date,
                payment_amount=payment_amount,
                receipt_no=receipt_no,
                source_id=payment_id,
                bank_name=bank_name,
                payment_mode=payment_mode
            )
            self.db.flush()
            logger.info(f"✓ LEDGER: Payment entry created (id={payment_ledger.id})")
            
            # ── Step 3: Create allocation record ──────────────────────────
            logger.info(f"🔷 LEDGER: Creating allocation")
            allocation = APReceiptAllocation(
                payment_id=payment_id,
                invoice_waiting_id=invoice_waiting_id,
                allocated_amount=payment_amount
            )
            self.db.add(allocation)
            self.db.flush()
            logger.info(f"✓ LEDGER: Allocation created (id={allocation.id})")
            
            # ── Step 4: Update running balances in ledger ─────────────────
            logger.info(f"🔷 LEDGER: Recalculating balances")
            self.recalculate_running_balance(supplier_key, company_key)
            logger.info(f"✓ LEDGER: Balances recalculated")
            
            # ── Step 5: Update supplier account ──────────────────────────
            logger.info(f"🔷 LEDGER: Updating supplier account")
            self.update_supplier_account(supplier_key, company_key, payment_date)
            logger.info(f"✓ LEDGER: Supplier account updated")
            
            logger.info(f"✅ LEDGER: SUCCESS - payment recorded (receipt={receipt_no})")
            
            return {
                "success": True,
                "receipt_no": receipt_no,
                "payment_id": payment_id,
                "supplier_key": supplier_key,
                "allocation_id": allocation.id
            }
        
        except Exception as e:
            logger.error(f"❌ LEDGER FAILED: {str(e)}", exc_info=True)
            return {
                "success": False,
                "error": str(e),
                "receipt_no": None,
                "payment_id": payment_id
            }

    # ────────────────────────────────────────────────────────────────
    # RUNNING BALANCE CALCULATION
    # ────────────────────────────────────────────────────────────────
    
    def recalculate_running_balance(self, supplier_key: int, company_key: str) -> None:
        """
        Recalculate running_balance for all ledger entries for this supplier.
        Now: running = running + credit - debit (Tally-style: positive = Cr/owe, negative = Dr/advance)
        """
        try:
            ledger_entries = self.db.query(APLedger).filter(
                APLedger.supplier_key == supplier_key,
                APLedger.company_key == company_key
            ).order_by(APLedger.entry_date, APLedger.id).all()
            running = Decimal("0")
            for entry in ledger_entries:
                running = running + (entry.credit or Decimal("0")) - (entry.debit or Decimal("0"))
                entry.running_balance = running
            logger.debug(f"Recalculated running balance for supplier {supplier_key}: {running}")
        except Exception as e:
            logger.error(f"Error recalculating running balance: {str(e)}", exc_info=True)
            raise

    # ────────────────────────────────────────────────────────────────
    # SUPPLIER ACCOUNT UPDATE
    # ────────────────────────────────────────────────────────────────
    
    def update_supplier_account(
        self,
        supplier_key: int,
        company_key: str,
        last_payment_date: Optional[date] = None
    ) -> APSupplierAccount:
        """
        Update/create supplier account with current balances.
        This is the "source of truth" for how much you owe (like ar_debtor_account).
        """
        try:
            # Get or create supplier account
            supplier_account = self.db.query(APSupplierAccount).filter(
                APSupplierAccount.supplier_key == supplier_key
            ).first()
            
            if not supplier_account:
                supplier_account = APSupplierAccount(
                    supplier_key=supplier_key,
                    company_key=company_key
                )
                self.db.add(supplier_account)
                self.db.flush()
            
            # Recalculate from ledger
            total_debit = self.db.query(
                func.coalesce(func.sum(APLedger.debit), Decimal("0"))
            ).filter(
                APLedger.supplier_key == supplier_key,
                APLedger.company_key == company_key
            ).scalar() or Decimal("0")
            
            total_credit = self.db.query(
                func.coalesce(func.sum(APLedger.credit), Decimal("0"))
            ).filter(
                APLedger.supplier_key == supplier_key,
                APLedger.company_key == company_key
            ).scalar() or Decimal("0")
            
            outstanding = total_debit - total_credit
            
            # Update account
            supplier_account.outstanding_amount = outstanding if outstanding > 0 else Decimal("0")
            supplier_account.unallocated_amount = outstanding if outstanding > 0 else Decimal("0")
            
            if last_payment_date:
                supplier_account.last_payment_date = datetime.combine(
                    last_payment_date, datetime.min.time()
                ) if isinstance(last_payment_date, date) else last_payment_date
            
            supplier_account.updated_at = datetime.utcnow()
            
            logger.info(
                f"Updated supplier account {supplier_key}: "
                f"outstanding={outstanding}, last_payment={last_payment_date}"
            )
            
            return supplier_account
        
        except Exception as e:
            logger.error(f"Error updating supplier account: {str(e)}", exc_info=True)
            raise

    # ────────────────────────────────────────────────────────────────
    # LEDGER QUERIES (for UI display)
    # ────────────────────────────────────────────────────────────────
    
    def get_supplier_ledger(
        self,
        supplier_key: int,
        company_key: Optional[str] = None,
        from_date: Optional[date] = None,
        to_date: Optional[date] = None,
        fiscal_period_id: Optional[int] = None
    ) -> list:
        """
        Fetch ledger entries for a supplier for UI display.
        Returns: List of ledger entries with running balances.
        Debit from ap_ledger, Credit from commercial_invoice (by supplier_key) using direct SQL.
        
        If fiscal_period_id is not provided, fetches current active fiscal period for the company.
        """
        # Determine fiscal_period_id to filter on
        if not fiscal_period_id and company_key:
            fiscal_period_id = get_current_fiscal_period_id(
                self.db, 
                int(company_key) if isinstance(company_key, str) and company_key.isdigit() else company_key
            )
        
        # 1. Get all entries from ap_ledger for this supplier (for all columns except credit)
        query_ledger = self.db.query(APLedger).filter(
            APLedger.supplier_key == supplier_key
        )
        if company_key:
            query_ledger = query_ledger.filter(APLedger.company_key == company_key)
        if fiscal_period_id:
            query_ledger = query_ledger.filter(APLedger.fiscal_period_id == fiscal_period_id)
        if from_date:
            query_ledger = query_ledger.filter(APLedger.entry_date >= from_date)
        if to_date:
            query_ledger = query_ledger.filter(APLedger.entry_date <= to_date)
        ledger_entries = [
            {
                "id": entry.id,
                "date": entry.entry_date.isoformat(),
                "particulars": entry.particulars,
                "description": entry.description,
                "debit": float(entry.debit or 0),
                "credit": 0.0,  # will be filled from commercial_invoice if matching
                "vch_type": getattr(entry, "vch_type", None),
                "vch_no": getattr(entry, "vch_no", None),
                "running_balance": None,  # Will be calculated after merge
                "source_type": entry.source_type.value if entry.source_type else None,
                "source_id": entry.source_id
            }
            for entry in query_ledger.order_by(APLedger.entry_date, APLedger.id).all()
        ]

        # 2. Get all CREDIT entries from commercial_invoice (by supplier_key) using direct SQL
        from app.db.purchase_db_session import PurchaseSessionLocal
        from app.core.config import settings
        purchase_db = PurchaseSessionLocal()
        from sqlalchemy import text as sql_text
        try:
            sql = f"""
                SELECT commercial_invoice_key, invoice_number, invoice_date, supplier_key, total_amount, gross_amount, company_key
                FROM {settings.INVENTORY_DB_NAME}.commercial_invoice
                WHERE supplier_key = :supplier_key
            """
            params = {"supplier_key": supplier_key}
            if company_key:
                sql += " AND company_key = :company_key"
                params["company_key"] = int(company_key) if company_key.isdigit() else company_key
            if from_date:
                sql += " AND invoice_date >= :from_date"
                params["from_date"] = from_date
            if to_date:
                sql += " AND invoice_date <= :to_date"
                params["to_date"] = to_date
            sql += " ORDER BY invoice_date, commercial_invoice_key"
            result = purchase_db.execute(sql_text(sql), params)
            credit_entries = []
            for row in result.mappings():
                invoice_date = row["invoice_date"]
                credit_entries.append({
                    "id": f"ci_{row['commercial_invoice_key']}",
                    "date": invoice_date.isoformat() if invoice_date else None,
                    "particulars": f"Commercial Invoice #{row['invoice_number']}",
                    "description": "Credit from commercial invoice",
                    "debit": 0.0,
                    "credit": float(row["total_amount"] or row["gross_amount"] or 0),
                    "vch_type": None,  # To be filled as per your next instruction
                    "vch_no": None,    # To be filled as per your next instruction
                    "running_balance": None,
                    "source_type": "COMMERCIAL_INVOICE",
                    "source_id": row["commercial_invoice_key"]
                })
        finally:
            purchase_db.close()

        # 3. Merge: Only ap_ledger entries for debit, only commercial_invoice for credit
        all_entries = ledger_entries + credit_entries
        all_entries = [e for e in all_entries if e["date"]]
        all_entries.sort(key=lambda x: (x["date"], str(x["id"])))

        # 4. Calculate opening balance (net before from_date)
        opening_balance = 0.0
        if from_date:
            # Calculate all debits and credits before from_date
            debit_sum = self.db.query(func.coalesce(func.sum(APLedger.debit), 0)).filter(
                APLedger.supplier_key == supplier_key,
                APLedger.entry_date < from_date
            )
            if company_key:
                debit_sum = debit_sum.filter(APLedger.company_key == company_key)
            debit_sum = debit_sum.scalar() or 0.0

            # Get all commercial_invoice credits before from_date
            from app.db.purchase_db_session import PurchaseSessionLocal
            from app.core.config import settings
            purchase_db = PurchaseSessionLocal()
            from sqlalchemy import text as sql_text
            try:
                sql = f"""
                    SELECT SUM(total_amount) as total_amount, SUM(gross_amount) as gross_amount
                    FROM {settings.INVENTORY_DB_NAME}.commercial_invoice
                    WHERE supplier_key = :supplier_key AND invoice_date < :from_date
                """
                params = {"supplier_key": supplier_key, "from_date": from_date}
                if company_key:
                    sql += " AND company_key = :company_key"
                    params["company_key"] = int(company_key) if company_key.isdigit() else company_key
                result = purchase_db.execute(sql_text(sql), params)
                row = result.fetchone()
                credit_sum = float(row[0] or row[1] or 0.0)
            finally:
                purchase_db.close()
            opening_balance = credit_sum - debit_sum
        # If no from_date, opening is 0

        # 5. Insert opening balance row at the top (if from_date is set)
        opening_row = None
        if from_date:
            if opening_balance > 0:
                opening_row = {
                    "id": "opening",
                    "date": from_date.isoformat(),
                    "particulars": "Dr Opening Balance" if opening_balance < 0 else "Cr Opening Balance",
                    "description": "Opening Balance",
                    "debit": 0.0,
                    "credit": abs(opening_balance),
                    "vch_type": None,
                    "vch_no": None,
                    "running_balance": opening_balance,
                    "source_type": "OPENING",
                    "source_id": None
                }
            elif opening_balance < 0:
                opening_row = {
                    "id": "opening",
                    "date": from_date.isoformat(),
                    "particulars": "Dr Opening Balance",
                    "description": "Opening Balance",
                    "debit": abs(opening_balance),
                    "credit": 0.0,
                    "vch_type": None,
                    "vch_no": None,
                    "running_balance": opening_balance,
                    "source_type": "OPENING",
                    "source_id": None
                }
        # 6. Calculate running balance (Tally-style: running = running + credit - debit)
        running = opening_balance
        entries_with_balance = []
        if opening_row:
            entries_with_balance.append(opening_row)
        for entry in all_entries:
            running = running + (entry["credit"] or 0) - (entry["debit"] or 0)
            entry["running_balance"] = running
            entries_with_balance.append(entry)

        return entries_with_balance

    def get_supplier_account_balance(self, supplier_key: int) -> Dict[str, Any]:
        """
        Get current balance summary for a supplier.
        """
        supplier_account = self.db.query(APSupplierAccount).filter(
            APSupplierAccount.supplier_key == supplier_key
        ).first()
        
        if not supplier_account:
            return {
                "supplier_key": supplier_key,
                "outstanding_amount": 0.0,
                "on_account_amount": 0.0,
                "advance_amount": 0.0,
                "last_payment_date": None
            }
        
        return {
            "supplier_key": supplier_key,
            "outstanding_amount": float(supplier_account.outstanding_amount or 0),
            "on_account_amount": float(supplier_account.on_account_amount or 0),
            "advance_amount": float(supplier_account.advance_amount or 0),
            "unallocated_amount": float(supplier_account.unallocated_amount or 0),
            "last_payment_date": supplier_account.last_payment_date.isoformat() if supplier_account.last_payment_date else None
        }
