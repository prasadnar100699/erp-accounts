# backend/app/repositories/cash_flow_repo.py
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.models.accounting.chart_of_accounts import ChartOfAccount
from app.models.accounting.general_ledger import GeneralLedgerEntry


class CashFlowRepository:
    def __init__(self, db: Session):
        self.db = db

    # ─────────────────────────────────────────────
    # Get Cash Flow Ledger Entries
    # ─────────────────────────────────────────────
    def get_cash_flow_entries(
        self,
        company_id: int,
        from_date,
        to_date,
    ):
        return (
            self.db.query(
                GeneralLedgerEntry.account_id.label("id"),
                ChartOfAccount.code.label("code"),
                ChartOfAccount.name.label("name"),
                ChartOfAccount.account_type.label("account_type"),
                ChartOfAccount.parent_id.label("parent_id"),
                func.coalesce(
                    func.sum(GeneralLedgerEntry.debit),
                    0
                ).label("debit"),
                func.coalesce(
                    func.sum(GeneralLedgerEntry.credit),
                    0
                ).label("credit"),
            )
            .join(
                ChartOfAccount,
                ChartOfAccount.id == GeneralLedgerEntry.account_id,
            )
            .filter(
                GeneralLedgerEntry.company_id == company_id,
                GeneralLedgerEntry.posting_date >= from_date,
                GeneralLedgerEntry.posting_date <= to_date,
            )
            .group_by(
                GeneralLedgerEntry.account_id,
                ChartOfAccount.code,
                ChartOfAccount.name,
                ChartOfAccount.account_type,
                ChartOfAccount.parent_id,
            )
            .order_by(
                ChartOfAccount.code.asc()
            )
            .all()
        )

    # ─────────────────────────────────────────────
    # Opening Cash Balance
    # ─────────────────────────────────────────────
    def get_opening_cash_balance(
        self,
        company_id: int,
        from_date,
    ):
        cash_keywords = ["cash", "bank", "petty"]

        query = (
            self.db.query(
                func.coalesce(
                    func.sum(GeneralLedgerEntry.debit),
                    0
                ).label("debit"),
                func.coalesce(
                    func.sum(GeneralLedgerEntry.credit),
                    0
                ).label("credit"),
            )
            .join(
                ChartOfAccount,
                ChartOfAccount.id == GeneralLedgerEntry.account_id,
            )
            .filter(
                GeneralLedgerEntry.company_id == company_id,
                GeneralLedgerEntry.posting_date < from_date,
            )
        )

        cash_filters = [
            ChartOfAccount.name.ilike(f"%{keyword}%") for keyword in cash_keywords
        ]

        query = query.filter(or_(*cash_filters))

        result = query.first()

        debit = float(result.debit or 0)
        credit = float(result.credit or 0)

        return debit - credit