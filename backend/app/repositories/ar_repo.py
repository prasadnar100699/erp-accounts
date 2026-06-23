# app/repositories/ar_repo.py
"""
Repository for Accounts Receivable (AR) domain operations.
Handles data access for receipts, invoices, customers, aging, etc.
Uses two database sessions: main accounts DB and sales DB.
"""

from typing import List, Optional, Dict, Any
from sqlalchemy.orm import Session
from sqlalchemy import text
import logging
from datetime import date, timedelta, datetime
from decimal import Decimal

# Models imports
from app.models.ar.ar_receipt import ARReceipt, ReceiptStatus, ARAuditLog
from app.models.ar.ar_invoice_state import ARInvoiceState
from app.models.ar.ar_receipt_allocation import ARReceiptAllocation
from app.models.ar.ar_debtor_account import ARDebtorAccount
from app.models.integration.sales_client_master import SalesClientMaster

logger = logging.getLogger(__name__)


class ARRepo:
    def __init__(self, db: Session, sales_db: Session):
        """
        Initialize repository with both database sessions.
        
        Args:
            db: Main accounts database session (where AR tables live)
            sales_db: Sales database session (source invoices, customers, etc.)
        """
        self.db = db
        self.sales_db = sales_db

    # -------------------------------------------------------------------------
    # Receipt-related queries
    # -------------------------------------------------------------------------

    def get_receipt(self, receipt_id: int) -> Optional[ARReceipt]:
        """Fetch a single receipt by ID."""
        return self.db.query(ARReceipt).filter(ARReceipt.receipt_id == receipt_id).first()

    def list_receipts(
        self,
        client_id: Optional[int] = None,
        status: Optional[ReceiptStatus] = None,
        date_from: Optional[date] = None,
        date_to: Optional[date] = None,
        fiscal_period_id: Optional[int] = None,
        skip: int = 0,
        limit: int = 100,
    ):
        query = self.db.query(ARReceipt)

        if client_id is not None:
            query = query.filter(ARReceipt.client_id == client_id)

        if status is not None:
            query = query.filter(ARReceipt.receipt_status == status)

        if date_from is not None:
            query = query.filter(ARReceipt.receipt_date >= date_from)

        if date_to is not None:
            query = query.filter(ARReceipt.receipt_date <= date_to)

        if fiscal_period_id is not None:
            from sqlalchemy import or_
            query = query.filter(
                or_(
                    ARReceipt.fiscal_period_id == fiscal_period_id,
                    ARReceipt.fiscal_period_id.is_(None)
                )
            )

        # Newest receipts first
        query = query.order_by(
            ARReceipt.receipt_date.desc(),
            ARReceipt.receipt_id.desc()
        )

        total = query.count()

        receipts = (
            query
            .offset(skip)
            .limit(limit)
            .all()
        )

        return receipts, total

    def add(self, instance: Any) -> None:
        """Generic add/commit helper."""
        self.db.add(instance)
        self.db.commit()
        self.db.refresh(instance)

    # -------------------------------------------------------------------------
    # Sales DB – Invoice & Customer related
    # -------------------------------------------------------------------------

    def get_approved_sales_head(
        self,
        skip: int = 0,
        limit: Optional[int] = None
    ) -> List[Dict[str, Any]]:
        """
        Fetch approved sales invoices from salesdb.sales_head.
        Returns list of dictionaries (flattened rows).
        """
        try:
            base_sql = """
                SELECT 
                    sh.sales_inv_id,
                    sh.approval_status,
                    sh.client_id,
                    cm.client_name,
                    sh.company_key,
                    sh.declaration,
                    sh.enquiry_id,
                    sh.entry_date,
                    sh.final_amount,
                    sh.final_total,
                    sh.inv_type,
                    sh.invoice_date,
                    sh.note,
                    sh.other_cust_info,
                    sh.pv_or_do_number,
                    sh.ref_client_po_number,
                    sh.tax_amount,
                    sh.user_id,
                    sh.warehouse_id,
                    sh.sales_inv_no,
                    sh.pending_by,
                    sh.reason,
                    sh.department_id,
                    sh.so_gr_number
                FROM sales_head sh
                LEFT JOIN client_master cm ON sh.client_id = cm.client_id
                WHERE sh.approval_status = 'APPROVED'
            """

            params = {}
            if limit is not None:
                base_sql += " LIMIT :limit OFFSET :skip"
                params = {"limit": limit, "skip": skip}

            rows = self.sales_db.execute(text(base_sql), params).fetchall()

            result = []
            for row in rows:
                invoice_dict = {
                    'sales_inv_id': row[0],
                    'approval_status': row[1],
                    'client_id': row[2],
                    'client_name': row[3],
                    'company_key': row[4],
                    'declaration': row[5],
                    'enquiry_id': row[6],
                    'entry_date': row[7],
                    'final_amount': float(row[8]) if row[8] else 0.0,
                    'final_total': float(row[9]) if row[9] else 0.0,
                    'inv_type': row[10],
                    'invoice_date': row[11],
                    'note': row[12],
                    'other_cust_info': row[13],
                    'pv_or_do_number': row[14],
                    'ref_client_po_number': row[15],
                    'tax_amount': float(row[16]) if row[16] else 0.0,
                    'user_id': row[17],
                    'warehouse_id': row[18],
                    'sales_inv_no': row[19],
                    'pending_by': row[20],
                    'reason': row[21],
                    'department_id': row[22],
                    'so_gr_number': row[23],
                    'currency': 'USD',  # hardcoded for now
                }
                result.append(invoice_dict)

            return result

        except Exception as e:
            logger.error(f"Error fetching approved sales_head: {str(e)}", exc_info=True)
            return []

    def get_all_customers(self, sales_db: Session, skip: int = 0, limit: int = None):
        """Fetch all clients from SALES_DB_NAME.client_master, return credit_limit as string, fetch all rows unless limit is set."""
        try:
            base_sql = """
                SELECT 
                    cm.client_id,
                    cm.client_name,
                    cm.client_address,
                    cm.client_type,
                    COALESCE(cm.credit_limit, cm.credit_amount, 0) AS credit_limit
                FROM client_master cm
            """
            params = {}

            if limit is not None:
                base_sql += " LIMIT :limit OFFSET :skip"
                params = {"limit": limit, "skip": skip}

            rows = self.sales_db.execute(text(base_sql), params).fetchall()

            result = []
            for row in rows:
                client_id = row[0]
                open_inv_sql = text("""
                    SELECT COUNT(*) 
                    FROM sales_head 
                    WHERE client_id = :client_id 
                    AND approval_status = 'APPROVED'
                """)
                open_inv_count = self.sales_db.execute(
                    open_inv_sql, {"client_id": client_id}
                ).scalar() or 0

                customer_dict = {
                    'id': str(client_id),
                    'name': row[1] or 'Unknown',
                    'type': row[3] or 'General',
                    'location': row[2] or '',
                    'outstanding': '',  # can be computed separately
                    'currency': 'USD',
                    'openInvoices': open_inv_count,
                    'creditLimit': str(row[4]) if row[4] is not None else '',
                }
                result.append(customer_dict)

            return result

        except Exception as e:
            logger.error(f"Error fetching clients from sales DB: {str(e)}", exc_info=True)
            return []

    # -------------------------------------------------------------------------
    # AR Invoice State / Aging related
    # -------------------------------------------------------------------------

    def get_invoice_state(self, invoice_state_id: int) -> Optional[ARInvoiceState]:
        """Fetch AR invoice state by internal ID."""
        return self.db.query(ARInvoiceState).filter(
            ARInvoiceState.invoice_state_id == invoice_state_id
        ).first()

    def get_invoice_state_by_invoice_id(self, source_invoice_id: int) -> Optional[ARInvoiceState]:
        """Fetch AR invoice state by source sales invoice ID."""
        return self.db.query(ARInvoiceState).filter(
            ARInvoiceState.source_invoice_id == source_invoice_id
        ).first()

    def get_open_invoices_for_client(self, client_id: int, fiscal_period_id: Optional[int] = None) -> List[ARInvoiceState]:
        """
        Get all open (outstanding > 0) invoice states for a client.
        Fetches from BOTH ar_invoice_state (synced) AND sales_head (approved but not yet synced).
        Optionally filter by fiscal_period_id.
        """
        from datetime import timedelta, datetime
        from decimal import Decimal
        
        # 1. Get already-synced invoices from ar_invoice_state
        query = self.db.query(ARInvoiceState).filter(
            ARInvoiceState.client_id == client_id,
            ARInvoiceState.outstanding_amount > 0
        )
        if fiscal_period_id is not None:
            query = query.filter(ARInvoiceState.fiscal_period_id == fiscal_period_id)
        synced_invoices = query.all()
        
        # 2. Get approved invoices from sales_head that are NOT yet in ar_invoice_state
        synced_invoice_ids = {inv.source_invoice_id for inv in synced_invoices}
        
        approved_sales_invoices = self.sales_db.execute(text("""
            SELECT sh.sales_inv_id, sh.sales_inv_no, sh.invoice_date, 
                   sh.final_amount, sh.client_id, sh.company_key
            FROM sales_head sh
            WHERE sh.approval_status = 'APPROVED' AND sh.client_id = :client_id
        """), {"client_id": client_id}).fetchall()
        
        # 3. Convert unsync­ed sales invoices to ARInvoiceState objects (in-memory, not persisted yet)
        virtual_invoices = []
        for sale_inv in approved_sales_invoices:
            if sale_inv.sales_inv_id not in synced_invoice_ids:
                # Create virtual ARInvoiceState object
                invoice_date = sale_inv.invoice_date.date() if isinstance(sale_inv.invoice_date, datetime) else sale_inv.invoice_date or date.today()
                due_date = invoice_date + timedelta(days=30)
                final_amount = Decimal(str(sale_inv.final_amount or 0))
                
                virtual_inv = ARInvoiceState(
                    invoice_state_id=None,  # Will be assigned when actually persisted
                    source_invoice_id=sale_inv.sales_inv_id,
                    invoice_no=sale_inv.sales_inv_no or f"INV-{sale_inv.sales_inv_id}",
                    invoice_date=invoice_date,
                    due_date=due_date,
                    client_id=client_id,
                    company_key=sale_inv.company_key or "ABC",
                    invoice_amount=final_amount,
                    received_amount=Decimal("0"),
                    outstanding_amount=final_amount,
                    payment_status="UNPAID",
                    currency_code="USD",
                    exchange_rate=Decimal("1.000000"),
                    base_amount=final_amount,
                    base_outstanding=final_amount,
                    gl_posted=False,
                )
                virtual_invoices.append(virtual_inv)
        
        # 4. Return combined list (synced + virtual)
        return synced_invoices + virtual_invoices

    def get_client(self, client_id: int) -> Optional[SalesClientMaster]:
        """Fetch client master record from sales DB."""
        return self.sales_db.query(SalesClientMaster).filter(
            SalesClientMaster.client_id == client_id
        ).first()

    def get_debtor_account(self, client_id: int) -> Optional[ARDebtorAccount]:
        """Fetch or create debtor account summary."""
        return self.db.query(ARDebtorAccount).filter(
            ARDebtorAccount.client_id == client_id
        ).first()

    # -------------------------------------------------------------------------
    # Audit & misc
    # -------------------------------------------------------------------------

    def get_audit_logs(self, receipt_id: int, limit: int = 100) -> List[ARAuditLog]:
        """Fetch recent audit logs for a receipt."""
        return self.db.query(ARAuditLog).filter(
            ARAuditLog.receipt_id == receipt_id
        ).order_by(ARAuditLog.performed_at.desc()).limit(limit).all()