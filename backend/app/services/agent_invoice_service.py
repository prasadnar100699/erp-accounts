# backend/app/services/agent_invoice_service.py
from decimal import Decimal
from sqlalchemy.orm import Session
from sqlalchemy import select, text
from app.services.accounting.event_posting_service import EventPostingService
from app.models.payment_waiting_list import PaymentWaitingList as PaymentWaiting
from app.models.integration.commercial_invoice import ExternalCommercialInvoice
from app.models.integration.commercial_invoice_details import ExternalCommercialInvoiceDetails
from app.core.config import settings
from app.models.accounting.journal_entry import JournalEntry
from app.models.accounting.journal_lines import JournalLine


class AgentInvoiceService:

    @staticmethod
    def get_agent_invoices(purchase_db: Session):
        query = text(f"""
            SELECT
                p.payment_waiting_id,
                p.against_type,
                p.amount_need_to_pay,
                p.company_key,
                p.invoice_date,
                p.invoice_number,
                p.order_for,
                p.partial_paid_amount,
                p.remark,
                p.status,
                p.total_amount,
                p.payment_status,
                p.forwarding_agent_key,
                p.tax_amount,
                p.currency_key,
                p.created_at,
                p.updated_at,
                c.gross_amount AS invoice_amount,
                c.commercial_invoice_key,
                sa.name AS agent_name,
                sa.supporting_account_type AS transaction_type,
                cm.currency_code,
                GROUP_CONCAT(
                    DISTINCT sm.supplier_name
                    SEPARATOR ', '
                ) AS supplier_name
            FROM {settings.INVENTORY_DB_NAME}.payment_waiting_list p
            LEFT JOIN {settings.INVENTORY_DB_NAME}.commercial_invoice c
                ON c.invoice_number = p.invoice_number
            LEFT JOIN {settings.INVENTORY_DB_NAME}.supporting_accounts sa
                ON sa.supporting_accounts_key = p.forwarding_agent_key
            LEFT JOIN {settings.USER_DB_NAME}.currency_master cm
                ON cm.currency_key = sa.currency_key
            LEFT JOIN {settings.INVENTORY_DB_NAME}.forwarding_agent_payment fap
                ON fap.forwarding_agent_key = p.forwarding_agent_key
            LEFT JOIN {settings.INVENTORY_DB_NAME}.supplier_master sm
                ON FIND_IN_SET(sm.supplier_key, fap.supplier_keys)
            WHERE p.against_type = 'AGENT_INVOICE'
            AND (
                    CAST(p.deleted AS UNSIGNED) = 0
                    OR p.deleted IS NULL
                )
            AND p.payment_status IN (
                'ACCOUNTED',
                'PAYMENT_CREATED',
                'BANK_SLIP_GENERATED',
                'PAID'
            )
            GROUP BY p.payment_waiting_id
            ORDER BY
                p.invoice_date DESC,
                p.payment_waiting_id DESC
        """)
        results = purchase_db.execute(query).fetchall()
        print("AGENT INVOICE COUNT =", len(results))
        data = []
        for row in results:
            row_dict = dict(row._mapping)
            data.append({
                "payment_waiting_id": row_dict.get("payment_waiting_id"),
                "against_type": row_dict.get("against_type"),
                "amount_need_to_pay": row_dict.get("amount_need_to_pay"),
                "company_key": row_dict.get("company_key"),
                "invoice_date": row_dict.get("invoice_date"),
                "invoice_number": row_dict.get("invoice_number"),
                "invoice_amount":
                    row_dict.get("invoice_amount")
                    or row_dict.get("total_amount"),
                "order_for": row_dict.get("order_for"),
                "agent_name": row_dict.get("agent_name"),
                "agent_key": row_dict.get("forwarding_agent_key"),
                "supplier_name": row_dict.get("supplier_name"),
                "transaction_type": row_dict.get("transaction_type"),
                "partial_paid_amount":
                    row_dict.get("partial_paid_amount"),
                "remark": row_dict.get("remark"),
                "status": row_dict.get("status"),
                "total_amount":
                    row_dict.get("total_amount"),
                "payment_status":
                    row_dict.get("payment_status"),
                "forwarding_agent_key":
                    row_dict.get("forwarding_agent_key"),
                "tax_amount":
                    row_dict.get("tax_amount"),
                "currency_key":
                    row_dict.get("currency_key"),
                "currency_code":
                    row_dict.get("currency_code"),
                "created_at":
                    row_dict.get("created_at"),
                "updated_at":
                    row_dict.get("updated_at"),
            })
        return data

    @staticmethod
    def get_agent_invoice_detail(
        purchase_db: Session,
        payment_waiting_id: int
    ):

        invoice_row = purchase_db.execute(
            text(f"""
                SELECT
                    pwl.*,
                    sa.name AS agent_name,
                    sa.supporting_account_type AS transaction_type,
                    cm.currency_code
                FROM {settings.INVENTORY_DB_NAME}.payment_waiting_list pwl
                LEFT JOIN {settings.INVENTORY_DB_NAME}.supporting_accounts sa
                    ON sa.supporting_accounts_key = pwl.forwarding_agent_key
                LEFT JOIN {settings.USER_DB_NAME}.currency_master cm
                    ON cm.currency_key = sa.currency_key
                WHERE pwl.payment_waiting_id = :payment_waiting_id
                AND pwl.against_type = 'AGENT_INVOICE'
                LIMIT 1
            """),
            {
                "payment_waiting_id": payment_waiting_id
            }
        ).fetchone()

        if not invoice_row:
            return None

        invoice = dict(invoice_row._mapping)

        commercial_invoice = None
        commercial_invoice_items = []

        if invoice.get("invoice_number"):

            ci_row = purchase_db.execute(
                text(f"""
                    SELECT *
                    FROM {settings.INVENTORY_DB_NAME}.commercial_invoice
                    WHERE invoice_number = :invoice_number
                    LIMIT 1
                """),
                {
                    "invoice_number": invoice["invoice_number"]
                }
            ).fetchone()

            if ci_row:

                commercial_invoice = dict(ci_row._mapping)

                commercial_invoice_key = commercial_invoice.get(
                    "commercial_invoice_key"
                )

                item_rows = purchase_db.execute(
                    text(f"""
                        SELECT *
                        FROM {settings.INVENTORY_DB_NAME}.commercial_invoice_details
                        WHERE commercial_invoice_key = :commercial_invoice_key
                        ORDER BY comm_inv_details_key
                    """),
                    {
                        "commercial_invoice_key": commercial_invoice_key
                    }
                ).fetchall()

                commercial_invoice_items = [
                    dict(row._mapping)
                    for row in item_rows
                ]

        return {
            "payment_waiting": {
                "payment_waiting_id": invoice.get("payment_waiting_id"),
                "against_type": invoice.get("against_type"),
                "amount_need_to_pay": invoice.get("amount_need_to_pay"),
                "company_key": invoice.get("company_key"),
                "invoice_date": invoice.get("invoice_date"),
                "invoice_number": invoice.get("invoice_number"),
                "order_for": invoice.get("order_for"),
                "agent_name": invoice.get("agent_name"),
                "agent_key": invoice.get("forwarding_agent_key"),
                "transaction_type": invoice.get("transaction_type"),
                "remark": invoice.get("remark"),
                "status": invoice.get("status"),
                "payment_status": invoice.get("payment_status"),
                "forwarding_agent_key": invoice.get("forwarding_agent_key"),
                "total_amount": invoice.get("total_amount"),
                "tax_amount": invoice.get("tax_amount"),
                "currency_key": invoice.get("currency_key"),
                "currency_code": invoice.get("currency_code"),
                "created_at": invoice.get("created_at"),
                "updated_at": invoice.get("updated_at"),
            },
            "forwarding_agent_invoice": {
                "agent_key": invoice.get("forwarding_agent_key"),
                "agent_name": invoice.get("agent_name"),
                "transaction_type": invoice.get("transaction_type"),
                "currency_code": invoice.get("currency_code")
            },
            "commercial_invoice": commercial_invoice,
            "commercial_invoice_items": commercial_invoice_items
        }


class AgentExpenseAccountingService:

    @staticmethod
    def get_accounting_preview(
        db: Session,
        purchase_db: Session,
        payment_waiting_id: int
    ):
        invoice = purchase_db.query(PaymentWaiting).filter(
            PaymentWaiting.payment_waiting_id == payment_waiting_id,
            PaymentWaiting.against_type == "AGENT_INVOICE"
        ).first()

        if not invoice:
            return {
                "success": False,
                "message": "Agent invoice not found"
            }

        amount = (
            invoice.total_amount
            or invoice.amount_need_to_pay
            or 0
        )

        event = db.execute(
            text("""
                SELECT id, event_code
                FROM accounting_event
                WHERE event_code = 'AP_AGENT_EXPENSE_INVOICE'
                AND is_active = 1
                LIMIT 1
            """)
        ).fetchone()

        if not event:
            raise ValueError(
                "Accounting event AP_AGENT_EXPENSE_INVOICE not configured"
            )

        mapping_rows = db.execute(
            text("""
                SELECT
                    aml.sequence,
                    aml.entry_type,
                    aml.account_id,
                    aml.description,
                    coa.code,
                    coa.name
                FROM accounting_event_mapping_line aml
                INNER JOIN chart_of_accounts coa
                    ON coa.id = aml.account_id
                WHERE aml.event_id = :event_id
                AND aml.is_active = 1
                ORDER BY aml.sequence
            """),
            {
                "event_id": event.id
            }
        ).fetchall()

        lines = []

        for row in mapping_rows:

            lines.append(
                {
                    "sequence": row.sequence,
                    "account_id": row.account_id,
                    "account_code": row.code,
                    "account_name": row.name,
                    "entry_type": row.entry_type,
                    "amount": float(amount),
                    "description": row.description,
                }
            )

        return {
            "success": True,
            "event_code": event.event_code,
            "voucher_type": "AP_AGENT_EXPENSE_INVOICE",
            "status": "PREVIEW",
            "payment_waiting_id": payment_waiting_id,
            "reference_number": invoice.invoice_number,
            "invoice_date": invoice.invoice_date,
            "agent_key": invoice.forwarding_agent_key,
            "company_key": invoice.company_key,
            "amount": float(amount),
            "lines": lines,
        }

    @staticmethod
    def create_invoice_voucher(
        db: Session,
        purchase_db: Session,
        payment_waiting_id: int,
        fiscal_period_id: int,
        created_by: int
    ):
        invoice = purchase_db.query(PaymentWaiting).filter(
            PaymentWaiting.payment_waiting_id == payment_waiting_id,
            PaymentWaiting.against_type == "AGENT_INVOICE"
        ).first()

        if not invoice:
            raise ValueError(
                f"Agent invoice {payment_waiting_id} not found"
            )

        existing = db.query(JournalEntry).filter(
            JournalEntry.reference_type == "AP_AGENT_EXPENSE_INVOICE",
            JournalEntry.reference_id == payment_waiting_id
        ).first()

        if existing:
            return {
                "message": "Voucher already exists",
                "journal_entry_id": existing.id,
                "voucher_number": existing.voucher_number,
                "is_posted": existing.is_posted,
            }

        amount = Decimal(
            str(
                invoice.total_amount
                or invoice.amount_need_to_pay
                or 0
            )
        )

        context = {
            "reference_id": payment_waiting_id,
            "reference_no": invoice.invoice_number,
            "invoice_number": invoice.invoice_number,
            "date": invoice.invoice_date,
            "invoice_date": invoice.invoice_date,

            "amount": amount,
            "total_amount": amount,
            "net_amount": amount,

            "supplier_key": invoice.forwarding_agent_key,
            "supplier_id": invoice.forwarding_agent_key,
            "agent_key": invoice.forwarding_agent_key,

            "company_key": invoice.company_key,
            "fiscal_period_id": fiscal_period_id,

            "tax_amount": Decimal("0")
        }
        currency_code = None

        currency_row = purchase_db.execute(
            text(f"""
                SELECT
                    cm.currency_code
                FROM {settings.INVENTORY_DB_NAME}.supporting_accounts sa
                LEFT JOIN {settings.USER_DB_NAME}.currency_master cm
                    ON cm.currency_key = sa.currency_key
                WHERE sa.supporting_accounts_key = :agent_key
                LIMIT 1
            """),
            {
                "agent_key": invoice.forwarding_agent_key
            }
        ).fetchone()

        currency_code = (
            currency_row.currency_code
            if currency_row and currency_row.currency_code
            else None
        )

        if not currency_code:
            raise ValueError(
                f"No currency configured for forwarding agent "
                f"{invoice.forwarding_agent_key}"
            )

        result = EventPostingService(db).create_and_post_event_journal(
            event_code="AP_AGENT_EXPENSE_INVOICE",
            context=context,
            company_id=invoice.company_key,
            currency=currency_code,
            exchange_rate=Decimal("1"),
            performed_by_id=created_by,
            performed_by_name="agent_invoice"
        )

        if result.get("status") not in (
            "posted",
            "created_and_posted",
            "posted_existing",
            "duplicate"
        ):
            raise ValueError(
                f"Posting failed: {result}"
            )

        existing_ap_state = db.execute(
            text("""
                SELECT id
                FROM ap_invoice_state
                WHERE source_invoice_id = :sid
            """),
            {
                "sid": payment_waiting_id
            }
        ).fetchone()

        if not existing_ap_state:

            db.execute(
                text("""
                    INSERT INTO ap_invoice_state (
                        source_invoice_id,
                        supplier_key,
                        invoice_number,
                        invoice_date,
                        currency_code,
                        total_amount,
                        outstanding_amount,
                        exchange_rate,
                        base_outstanding,
                        status,
                        company_key,
                        created_at,
                        updated_at
                    )
                    VALUES (
                        :source_invoice_id,
                        :supplier_key,
                        :invoice_number,
                        :invoice_date,
                        :currency_code,
                        :total_amount,
                        :outstanding_amount,
                        1,
                        :base_outstanding,
                        'OPEN',
                        :company_key,
                        NOW(),
                        NOW()
                    )
                """),
                {
                    "source_invoice_id": payment_waiting_id,
                    "supplier_key": invoice.forwarding_agent_key,
                    "invoice_number": invoice.invoice_number,
                    "invoice_date": invoice.invoice_date,
                    "currency_code": currency_code,
                    "total_amount": amount,
                    "outstanding_amount": amount,
                    "base_outstanding": amount,
                    "company_key": invoice.company_key,
                }
            )
            purchase_db.execute(
                text(f"""
                    UPDATE {settings.INVENTORY_DB_NAME}.payment_waiting_list
                    SET
                        payment_status = 'ACCOUNTED',
                        updated_at = NOW()
                    WHERE payment_waiting_id = :payment_waiting_id
                """),
                {
                    "payment_waiting_id": payment_waiting_id
                }
            )

            purchase_db.commit()

        db.commit()

        return {
            "success": True,
            "message": "Agent Expense Invoice posted successfully",
            "posting_result": result
        }