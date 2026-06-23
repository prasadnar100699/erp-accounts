# backend/app/services/trial_balance_service.py

from decimal import Decimal
from typing import Dict, List
from sqlalchemy import text
from app.repositories.trial_balance_repo import TrialBalanceRepository
from app.schemas.trial_balance import (
    TrialBalanceResponse,
    TrialBalanceRow,
    TrialBalanceTotals,
)


class TrialBalanceService:

    @staticmethod
    def get_trial_balance(
        db,
        from_date,
        to_date,
        company_id,
        include_zero_balance: bool = False,
    ) -> TrialBalanceResponse:
        # Fetch data
        coa_rows = TrialBalanceRepository.get_chart_of_accounts(db)
        opening_balances = TrialBalanceRepository.get_opening_balances(
            db, from_date, company_id
        )
        period_balances = TrialBalanceRepository.get_period_balances(
            db, from_date, to_date, company_id
        )

        nodes: Dict[int, TrialBalanceRow] = {}

        for coa in coa_rows:
            account_id = coa["id"]

            opening = opening_balances.get(account_id, {})
            period = period_balances.get(account_id, {})

            opening_debit = Decimal(str(opening.get("opening_debit", 0)))
            opening_credit = Decimal(str(opening.get("opening_credit", 0)))
            period_debit = Decimal(str(period.get("period_debit", 0)))
            period_credit = Decimal(str(period.get("period_credit", 0)))

            # Calculate net closing balance
            net_balance = (opening_debit - opening_credit) + (period_debit - period_credit)

            closing_debit = Decimal("0.00")
            closing_credit = Decimal("0.00")

            if net_balance >= 0:
                closing_debit = net_balance
            else:
                closing_credit = abs(net_balance)

            node = TrialBalanceRow(
                id=account_id,
                code=coa["code"],
                name=coa["name"],
                parent_id=coa.get("parent_id"),
                level=0,
                is_group=bool(coa.get("is_group", False)),
                allow_posting=bool(coa.get("allow_posting", False)),
                opening_debit=opening_debit,
                opening_credit=opening_credit,
                period_debit=period_debit,
                period_credit=period_credit,
                closing_debit=closing_debit,
                closing_credit=closing_credit,
                children=[],
            )
            nodes[account_id] = node

        # Build hierarchy
        root_nodes: List[TrialBalanceRow] = []
        for node in nodes.values():
            if node.parent_id and node.parent_id in nodes:
                parent = nodes[node.parent_id]
                node.level = parent.level + 1
                parent.children.append(node)
            else:
                root_nodes.append(node)

        # Aggregate group totals (bottom-up)
        TrialBalanceService._aggregate_group_totals(root_nodes)

        # Filter zero balance if requested
        if not include_zero_balance:
            root_nodes = TrialBalanceService._remove_zero_balance_rows(root_nodes)

        # Calculate grand totals
        totals = TrialBalanceService._calculate_totals(root_nodes)

        is_balanced = abs(totals.closing_debit - totals.closing_credit) < Decimal("0.01")

        return TrialBalanceResponse(
            success=True,
            is_balanced=is_balanced,
            rows=root_nodes,
            totals=totals,
        )

    @staticmethod
    def _aggregate_group_totals(nodes: List[TrialBalanceRow]):
        """Recursively aggregate children into parent groups"""
        for node in nodes:
            if node.children:
                TrialBalanceService._aggregate_group_totals(node.children)

                # Add children's totals to group
                for child in node.children:
                    node.opening_debit += child.opening_debit
                    node.opening_credit += child.opening_credit
                    node.period_debit += child.period_debit
                    node.period_credit += child.period_credit
                    node.closing_debit += child.closing_debit
                    node.closing_credit += child.closing_credit

    @staticmethod
    def _remove_zero_balance_rows(nodes: List[TrialBalanceRow]) -> List[TrialBalanceRow]:
        """Remove accounts with zero balance (keep groups with children)"""
        filtered = []

        for node in nodes:
            if node.children:
                node.children = TrialBalanceService._remove_zero_balance_rows(node.children)

            has_balance = (
                node.opening_debit != 0
                or node.opening_credit != 0
                or node.period_debit != 0
                or node.period_credit != 0
                or node.closing_debit != 0
                or node.closing_credit != 0
            )

            if has_balance or node.children or node.is_group:
                filtered.append(node)

        return filtered

    @staticmethod
    def _calculate_totals(nodes: List[TrialBalanceRow]) -> TrialBalanceTotals:
        totals = TrialBalanceTotals()

        def walk(items: List[TrialBalanceRow]):
            for item in items:
                totals.opening_debit += item.opening_debit
                totals.opening_credit += item.opening_credit
                totals.period_debit += item.period_debit
                totals.period_credit += item.period_credit
                totals.closing_debit += item.closing_debit
                totals.closing_credit += item.closing_credit

                if item.children:
                    walk(item.children)

        walk(nodes)
        return totals

    @staticmethod
    def get_active_fiscal_period(
        db,
        company_id: int
    ):

        query = text("""
            SELECT
                fp.id,
                fp.period_name AS fiscal_name,
                fp.start_date,
                fp.end_date,
                fp.year,

                cfs.fiscal_year_start_month,
                cfs.fiscal_year_end_month

            FROM company_fiscal_settings cfs

            JOIN fiscal_periods fp
                ON fp.id = cfs.current_fiscal_period_id

            WHERE cfs.company_key = :company_id

            LIMIT 1
        """)

        result = db.execute(
            query,
            {
                "company_id": company_id
            }
        ).fetchone()

        if not result:
            return None

        return dict(result._mapping)

    @staticmethod
    def get_account_groups(db):

        query = text("""
            SELECT
                id,
                code,
                name
            FROM chart_of_accounts
            WHERE parent_id IS NULL
            AND is_group = 1
            AND is_active = 1
            ORDER BY code
        """)

        result = db.execute(query).fetchall()

        return [
            dict(row._mapping)
            for row in result
        ]