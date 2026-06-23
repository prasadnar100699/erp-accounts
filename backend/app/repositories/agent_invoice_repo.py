# backend/app/repositories/agent_invoice_repo.py

from sqlalchemy.orm import Session
from sqlalchemy import text
from typing import List, Dict, Any

from app.core.config import settings
from app.core.logging import logger


class AgentInvoiceRepository:

    @staticmethod
    def get_agent_invoices(db: Session) -> List[Dict[str, Any]]:
        """
        Get ALL approved/ready agent invoices
        with supplier name + transaction type
        """

        try:

            query = f"""
                SELECT 
                    pwl.payment_waiting_id,
                    pwl.against_type,
                    pwl.amount_need_to_pay,
                    pwl.company_key,
                    pwl.invoice_date,
                    pwl.invoice_number,
                    pwl.order_for,
                    pwl.partial_paid_amount,
                    pwl.remark,
                    pwl.status,
                    pwl.total_amount,
                    pwl.payment_status,
                    pwl.forwarding_agent_key,
                    pwl.tax_amount,
                    pwl.currency_key,
                    pwl.created_at,
                    pwl.updated_at,

                    sa.supporting_account_type AS transaction_type,

                    GROUP_CONCAT(
                        DISTINCT sm.supplier_name
                        SEPARATOR ', '
                    ) AS supplier_name

                FROM {settings.INVENTORY_DB_NAME}.payment_waiting_list pwl

                LEFT JOIN {settings.INVENTORY_DB_NAME}.forwarding_agent_payment fap
                    ON fap.forwarding_agent_key = pwl.forwarding_agent_key

                LEFT JOIN {settings.INVENTORY_DB_NAME}.supplier_master sm
                    ON FIND_IN_SET(sm.supplier_key, fap.supplier_keys)

                LEFT JOIN {settings.INVENTORY_DB_NAME}.supporting_accounts sa
                    ON sa.supporting_accounts_key = pwl.forwarding_agent_key

                WHERE pwl.against_type = 'AGENT_INVOICE'
                  AND (pwl.deleted = 0 OR pwl.deleted IS NULL)
                  AND (
                        pwl.status = 'APPROVED'
                        OR pwl.payment_status = 'READY_FOR_PAYMENT'
                  )

                GROUP BY pwl.payment_waiting_id

                ORDER BY pwl.payment_waiting_id DESC
            """

            result = db.execute(text(query))

            rows = result.fetchall()

            data = [
                dict(row._mapping)
                for row in rows
            ]

            logger.info(
                f"Agent invoices list returned: {len(data)} records"
            )

            return data

        except Exception as e:

            logger.error(
                f"Error in get_agent_invoices: {str(e)}",
                exc_info=True
            )

            raise

    @staticmethod
    def get_agent_invoice_detail(
        db: Session,
        payment_waiting_id: int
    ) -> Dict[str, Any]:
        """
        Get full nested details of one agent invoice
        """

        try:

            # =====================================================
            # PAYMENT WAITING + TRANSACTION TYPE
            # =====================================================

            main_row = db.execute(
                text(f"""
                    SELECT
                        pwl.*,

                        sa.supporting_account_type AS transaction_type

                    FROM {settings.INVENTORY_DB_NAME}.payment_waiting_list pwl

                    LEFT JOIN {settings.INVENTORY_DB_NAME}.supporting_accounts sa
                        ON sa.supporting_accounts_key = pwl.forwarding_agent_key

                    WHERE pwl.payment_waiting_id = :id
                      AND pwl.against_type = 'AGENT_INVOICE'
                      AND (pwl.deleted = 0 OR pwl.deleted IS NULL)
                """),
                {
                    "id": payment_waiting_id
                }
            ).fetchone()

            if not main_row:

                return {
                    "payment_waiting": None
                }

            main_data = dict(main_row._mapping)

            forwarding_agent_key = main_data.get(
                "forwarding_agent_key"
            )

            # =====================================================
            # FORWARDING AGENT INVOICE
            # =====================================================

            forwarding_data = None

            commercial_inv_key = None

            if forwarding_agent_key:

                fa_row = db.execute(
                    text(f"""
                        SELECT *
                        FROM {settings.INVENTORY_DB_NAME}.forwarding_agent_payment
                        WHERE forwarding_agent_key = :fa_key
                    """),
                    {
                        "fa_key": forwarding_agent_key
                    }
                ).fetchone()

                if fa_row:

                    forwarding_data = dict(
                        fa_row._mapping
                    )

                    commercial_inv_key = forwarding_data.get(
                        "commercial_inv_key"
                    )

            # =====================================================
            # COMMERCIAL INVOICE
            # =====================================================

            commercial_data = None

            if commercial_inv_key:

                ci_row = db.execute(
                    text(f"""
                        SELECT *
                        FROM {settings.INVENTORY_DB_NAME}.commercial_invoice
                        WHERE commercial_invoice_key = :ci_key
                    """),
                    {
                        "ci_key": commercial_inv_key
                    }
                ).fetchone()

                if ci_row:

                    commercial_data = dict(
                        ci_row._mapping
                    )

            # =====================================================
            # COMMERCIAL INVOICE ITEMS
            # =====================================================

            items_data = []

            if commercial_inv_key:

                items_rows = db.execute(
                    text(f"""
                        SELECT *
                        FROM {settings.INVENTORY_DB_NAME}.commercial_invoice_details
                        WHERE commercial_invoice_key = :ci_key
                        ORDER BY comm_inv_details_key
                    """),
                    {
                        "ci_key": commercial_inv_key
                    }
                ).fetchall()
                items_data = [
                    dict(row._mapping)
                    for row in items_rows
                ]
            logger.info(
                f"Agent invoice detail fetched: {payment_waiting_id}"
            )
            return {
                "payment_waiting": main_data,
                "forwarding_agent_invoice": forwarding_data,
                "commercial_invoice": commercial_data,
                "commercial_invoice_items": items_data
            }

        except Exception as e:
            logger.error(
                f"Error in detail fetch {payment_waiting_id}: {str(e)}",
                exc_info=True
            )
            raise