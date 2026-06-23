# backend/app/repositories/trial_balance_repo.py

from datetime import date

from sqlalchemy import text
from sqlalchemy.orm import Session


class TrialBalanceRepository:

    @staticmethod
    def get_chart_of_accounts(db: Session):
        query = text("""
            SELECT
                id,
                code,
                name,
                parent_id,
                account_type,
                normal_balance,
                is_group,
                allow_posting
            FROM chart_of_accounts
            WHERE is_active = 1
            ORDER BY code
        """)

        result = db.execute(query)

        return [
            dict(row._mapping)
            for row in result
        ]

    @staticmethod
    def get_opening_balances(
        db: Session,
        from_date: date,
        company_id: int
    ):
        query = text("""
            SELECT
                gle.account_id,
                COALESCE(SUM(gle.debit), 0) AS opening_debit,
                COALESCE(SUM(gle.credit), 0) AS opening_credit
            FROM general_ledger_entries gle
            WHERE gle.posting_date < :from_date
            AND gle.company_id = :company_id
            GROUP BY gle.account_id
        """)

        result = db.execute(
            query,
            {
                "from_date": from_date,
                "company_id": company_id
            }
        )

        return {
            row.account_id: {
                "opening_debit": row.opening_debit,
                "opening_credit": row.opening_credit
            }
            for row in result
        }

    @staticmethod
    def get_period_balances(
        db: Session,
        from_date: date,
        to_date: date,
        company_id: int
    ):
        query = text("""
            SELECT
                gle.account_id,
                COALESCE(SUM(gle.debit), 0) AS period_debit,
                COALESCE(SUM(gle.credit), 0) AS period_credit
            FROM general_ledger_entries gle
            WHERE DATE(gle.posting_date)
                BETWEEN :from_date AND :to_date
            AND gle.company_id = :company_id
            GROUP BY gle.account_id
        """)

        result = db.execute(
            query,
            {
                "from_date": from_date,
                "to_date": to_date,
                "company_id": company_id
            }
        )

        return {
            row.account_id: {
                "period_debit": row.period_debit,
                "period_credit": row.period_credit
            }
            for row in result
        }