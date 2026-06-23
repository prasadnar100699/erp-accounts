# backend/app/services/sti_invoice_service.py
from decimal import Decimal
from sqlalchemy.orm import Session
from sqlalchemy import text
from datetime import datetime
from typing import Dict, Any

from app.core.exceptions import RecordNotFoundError


class STIInvoiceService:

    @staticmethod
    def get_sti_invoices(sales_db: Session, status: str = None):
        """List STI invoices - show all by default (including PENDING)"""
        where_clause = ""
        params = {}

        if status:
            where_clause = "WHERE si.approval_status = :status"
            params["status"] = status.upper()
        else:
            # Show all if no status filter
            where_clause = ""

        query = text(f"""
            SELECT
                si.sti_invoice as sti_invoice_id,
                si.sti_inv_no,
                si.sales_inv_id,
                si.client_id,
                si.company_key,
                si.payment_date,
                si.collection_period,
                si.commission_amt,
                si.commission_per,
                si.approval_status,

                cm.client_name,
                sh.sales_inv_no,
                sh.payment_status
            FROM sti_invoice si
            LEFT JOIN client_master cm ON cm.client_id = si.client_id
            LEFT JOIN sales_head sh ON sh.sales_inv_id = si.sales_inv_id
            {where_clause}
            ORDER BY si.sti_invoice DESC
        """)

        rows = sales_db.execute(query, params).fetchall()

        return [
            {
                "sti_invoice_id": row.sti_invoice_id,
                "sti_inv_no": row.sti_inv_no,
                "sales_inv_id": row.sales_inv_id,
                "sales_inv_no": row.sales_inv_no,
                "client_id": row.client_id,
                "client_name": row.client_name,
                "commission_amt": float(row.commission_amt or 0),
                "commission_per": float(row.commission_per or 0),
                "payment_date": row.payment_date,
                "collection_period": row.collection_period,
                "approval_status": row.approval_status,
                "payment_status": row.payment_status
            }
            for row in rows
        ]

    @staticmethod
    def get_sti_invoice_detail(sales_db: Session, sti_invoice_id: int):
        """Get single STI invoice detail"""
        row = sales_db.execute(
            text("""
                SELECT
                    si.*,
                    cm.client_name,
                    cm.credit_period,
                    cm.payment_mode,
                    ccd.contact_name,
                    ccd.contact_no,
                    ccd.email_id,
                    sh.sales_inv_no,
                    sh.invoice_date,
                    sh.final_amount,
                    sh.payment_status
                FROM sti_invoice si
                LEFT JOIN client_master cm ON cm.client_id = si.client_id
                LEFT JOIN client_contact_details ccd ON ccd.contact_id = si.contact_person_id
                LEFT JOIN sales_head sh ON sh.sales_inv_id = si.sales_inv_id
                WHERE si.sti_invoice = :sti_invoice_id
            """),
            {"sti_invoice_id": sti_invoice_id}
        ).fetchone()

        if not row:
            return None

        data = dict(row._mapping)

        return {
            "sti_invoice": data,
            "client": {
                "client_id": data.get("client_id"),
                "client_name": data.get("client_name"),
                "contact_name": data.get("contact_name"),
                "contact_no": data.get("contact_no"),
                "email_id": data.get("email_id"),
                "credit_period": data.get("credit_period"),
                "payment_mode": data.get("payment_mode")
            },
            "sales_invoice": {
                "sales_inv_id": data.get("sales_inv_id"),
                "sales_inv_no": data.get("sales_inv_no"),
                "invoice_date": data.get("invoice_date"),
                "final_amount": data.get("final_amount"),
                "payment_status": data.get("payment_status")
            }
        }


class STIExpenseAccountingService:

    @staticmethod
    def get_accounting_preview(
        db: Session,
        sales_db: Session,
        sti_invoice_id: int
    ) -> Dict[str, Any]:
        """Preview accounting entries before posting voucher"""
        detail = STIInvoiceService.get_sti_invoice_detail(sales_db, sti_invoice_id)
        if not detail:
            raise RecordNotFoundError(f"STI Invoice {sti_invoice_id} not found")

        sti = detail["sti_invoice"]
        commission_amt = Decimal(str(sti.get("commission_amt") or 0))

        preview = {
            "sti_invoice_id": sti_invoice_id,
            "sti_inv_no": sti.get("sti_inv_no"),
            "client_id": sti.get("client_id"),
            "client_name": detail["client"].get("client_name"),
            "commission_amount": float(commission_amt),
            "suggested_entries": [
                {
                    "account": "Commission Expense / Brokerage",
                    "type": "DEBIT",
                    "amount": float(commission_amt),
                    "narration": f"Commission for STI {sti.get('sti_inv_no')}"
                },
                {
                    "account": "Client / Payable Account",
                    "type": "CREDIT",
                    "amount": float(commission_amt),
                    "narration": f"Payable to {detail['client'].get('client_name')}"
                }
            ],
            "total_debit": float(commission_amt),
            "total_credit": float(commission_amt),
            "is_balanced": True
        }

        return preview

    @staticmethod
    def create_invoice_voucher(
        db: Session,
        sales_db: Session,
        sti_invoice_id: int,
        fiscal_period_id: int,
        created_by: int
    ) -> Dict[str, Any]:
        """Create accounting voucher for STI Commission"""
        detail = STIInvoiceService.get_sti_invoice_detail(sales_db, sti_invoice_id)
        if not detail:
            raise RecordNotFoundError(f"STI Invoice {sti_invoice_id} not found")

        sti = detail["sti_invoice"]
        commission_amt = Decimal(str(sti.get("commission_amt") or 0))

        if commission_amt <= 0:
            raise ValidationError("Commission amount must be greater than zero")

        # TODO: Map proper ledger accounts (you can make this configurable)
        context = {
            "reference_id": sti_invoice_id,
            "reference_no": sti.get("sti_inv_no"),
            "date": sti.get("payment_date") or datetime.utcnow().date(),
            "client_id": sti.get("client_id"),
            "company_key": sti.get("company_key"),
            "commission_amount": commission_amt,
            "narration": f"Commission Payment - STI {sti.get('sti_inv_no')}"
        }

        posting_service = EventPostingService(db)

        result = posting_service.create_and_post_event_journal(
            event_code="STI_COMMISSION",   # You should add this event in accounting_event table
            context=context,
            company_id=1,
            currency="INR",
            exchange_rate=Decimal("1.0"),
            performed_by_id=created_by,
            performed_by_name="system"
        )

        return {
            "status": "success",
            "journal_id": result.get("journal_id"),
            "message": f"Accounting voucher created successfully for STI {sti.get('sti_inv_no')}",
            "commission_amount": float(commission_amt)
        }