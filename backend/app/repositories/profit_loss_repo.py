from datetime import date

from sqlalchemy import text
from sqlalchemy.orm import Session


class ProfitLossRepository:

    @staticmethod
    def get_profit_loss_data(db, from_date, to_date, company_id):
        
        query = text("""
            SELECT
                coa.id,
                coa.code AS account_code,
                coa.name AS account_name,
                coa.account_type,
                coa.parent_id,
                coa.normal_balance,

                COALESCE(SUM(gle.debit), 0) AS total_debit,
                COALESCE(SUM(gle.credit), 0) AS total_credit

            FROM chart_of_accounts coa
            LEFT JOIN general_ledger_entries gle 
                ON gle.account_id = coa.id 
            AND gle.company_id = :company_id
            AND DATE(gle.posting_date) BETWEEN :from_date AND :to_date

            WHERE coa.allow_posting = 1
            AND coa.is_active = 1
            AND coa.account_type IN ('INCOME', 'EXPENSE')

            GROUP BY 
                coa.id, coa.code, coa.name, coa.account_type, 
                coa.parent_id, coa.normal_balance

            ORDER BY coa.code
        """)

        rows = db.execute(query, {
            "from_date": from_date,
            "to_date": to_date,
            "company_id": company_id
        }).mappings().all()

        return rows

    @staticmethod
    def get_expense_accounts(
        db: Session,
        from_date: date,
        to_date: date,
        company_id: int
    ):

        query = text("""
            SELECT
                coa.id,
                coa.code,
                coa.name,

                COALESCE(SUM(gle.debit), 0) -
                COALESCE(SUM(gle.credit), 0) AS amount

            FROM chart_of_accounts coa

            LEFT JOIN general_ledger_entries gle
                ON gle.account_id = coa.id
                AND DATE(gle.posting_date)
                    BETWEEN :from_date AND :to_date
                AND gle.company_id = :company_id

            WHERE coa.code LIKE '5%'
            AND coa.allow_posting = 1

            GROUP BY coa.id, coa.code, coa.name

            ORDER BY coa.code
        """)

        result = db.execute(
            query,
            {
                "from_date": from_date,
                "to_date": to_date,
                "company_id": company_id
            }
        )

        return [dict(row._mapping) for row in result]