# backend/app/repositories/balance_sheet_repo.py
from datetime import date

from sqlalchemy import text
from sqlalchemy.orm import Session


class BalanceSheetRepository:

    @staticmethod
    def get_chart_of_accounts(
        db: Session,
        account_type: str,
    ):

        query = text("""
            SELECT
                id,
                code,
                name,
                parent_id,
                account_type,
                is_group,
                allow_posting
            FROM chart_of_accounts
            WHERE is_active = 1
            AND UPPER(account_type) = :account_type
            ORDER BY code
        """)

        result = db.execute(
            query,
            {
                "account_type": account_type
            }
        )

        return [
            dict(row._mapping)
            for row in result
        ]

    @staticmethod
    def get_account_balances(
        db: Session,
        account_type: str,
        from_date: date,
        to_date: date,
        company_id: int,
    ):

        query = text("""
            SELECT
                coa.id,
                coa.code,
                coa.name,
                coa.parent_id,
                coa.account_type,
                coa.is_group,
                coa.allow_posting,

                COALESCE(SUM(gle.debit), 0) AS total_debit,
                COALESCE(SUM(gle.credit), 0) AS total_credit

            FROM chart_of_accounts coa

            LEFT JOIN general_ledger_entries gle
                ON gle.account_id = coa.id
                AND gle.company_id = :company_id
                AND DATE(gle.posting_date)
                    BETWEEN :from_date AND :to_date

            WHERE coa.is_active = 1
            AND UPPER(coa.account_type) = :account_type
            AND coa.allow_posting = 1

            GROUP BY
                coa.id,
                coa.code,
                coa.name,
                coa.parent_id,
                coa.account_type,
                coa.is_group,
                coa.allow_posting

            ORDER BY coa.code
        """)

        result = db.execute(
            query,
            {
                "account_type": account_type,
                "from_date": from_date,
                "to_date": to_date,
                "company_id": company_id,
            }
        )

        rows = []

        for row in result:

            row = dict(row._mapping)

            debit = float(row["total_debit"] or 0)
            credit = float(row["total_credit"] or 0)

            if account_type.upper() == "ASSET":
                amount = debit - credit
            else:
                amount = credit - debit

            rows.append(
                {
                    "id": row["id"],
                    "code": row["code"],
                    "name": row["name"],
                    "parent_id": row["parent_id"],
                    "account_type": row["account_type"],
                    "is_group": row["is_group"],
                    "allow_posting": row["allow_posting"],
                    "amount": round(amount, 2),
                }
            )

        return rows

    @staticmethod
    def get_current_year_profit(
        db: Session,
        from_date: date,
        to_date: date,
        company_id: int,
    ):

        income_query = text("""
            SELECT
                COALESCE(SUM(gle.credit), 0)
                -
                COALESCE(SUM(gle.debit), 0)
                AS income_total

            FROM general_ledger_entries gle

            INNER JOIN chart_of_accounts coa
                ON coa.id = gle.account_id

            WHERE coa.account_type = 'INCOME'
            AND gle.company_id = :company_id
            AND DATE(gle.posting_date)
                BETWEEN :from_date AND :to_date
        """)

        expense_query = text("""
            SELECT
                COALESCE(SUM(gle.debit), 0)
                -
                COALESCE(SUM(gle.credit), 0)
                AS expense_total

            FROM general_ledger_entries gle

            INNER JOIN chart_of_accounts coa
                ON coa.id = gle.account_id

            WHERE coa.account_type = 'EXPENSE'
            AND gle.company_id = :company_id
            AND DATE(gle.posting_date)
                BETWEEN :from_date AND :to_date
        """)

        income_result = db.execute(
            income_query,
            {
                "from_date": from_date,
                "to_date": to_date,
                "company_id": company_id,
            }
        ).fetchone()

        expense_result = db.execute(
            expense_query,
            {
                "from_date": from_date,
                "to_date": to_date,
                "company_id": company_id,
            }
        ).fetchone()

        income_total = float(
            income_result.income_total or 0
        )

        expense_total = float(
            expense_result.expense_total or 0
        )

        return round(
            income_total - expense_total,
            2,
        )