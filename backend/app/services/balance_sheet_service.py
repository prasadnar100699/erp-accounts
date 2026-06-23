# backend/app/services/balance_sheet_service.py
from datetime import date
from sqlalchemy.orm import Session

from app.repositories.balance_sheet_repo import (
    BalanceSheetRepository,
)


class BalanceSheetService:

    def __init__(self, db: Session):
        self.db = db

    def build_tree(self, accounts):

        account_map = {}

        for acc in accounts:
            acc["children"] = []
            account_map[acc["id"]] = acc

        root_nodes = []

        for acc in accounts:

            parent_id = acc.get("parent_id")

            if parent_id and parent_id in account_map:
                account_map[parent_id]["children"].append(acc)
            else:
                root_nodes.append(acc)

        def calculate_group_totals(node):

            if node["children"]:
                total = 0

                for child in node["children"]:
                    total += calculate_group_totals(child)

                if node["is_group"]:
                    node["amount"] = round(total, 2)

            return node["amount"]

        for root in root_nodes:
            calculate_group_totals(root)

        return root_nodes

    def calculate_total(self, accounts):

        total = 0

        for node in accounts:
            total += float(node["amount"] or 0)

        return round(total, 2)

    def get_balance_sheet(
        self,
        from_date: date,
        to_date: date,
        company_id: int,
    ):

        assets_raw = BalanceSheetRepository.get_account_balances(
            self.db,
            "ASSET",
            from_date,
            to_date,
            company_id,
        )

        liabilities_raw = BalanceSheetRepository.get_account_balances(
            self.db,
            "LIABILITY",
            from_date,
            to_date,
            company_id,
        )

        equity_raw = BalanceSheetRepository.get_account_balances(
            self.db,
            "EQUITY",
            from_date,
            to_date,
            company_id,
        )

        current_year_profit = BalanceSheetRepository.get_current_year_profit(
            self.db,
            from_date,
            to_date,
            company_id,
        )

        equity_raw.append(
            {
                "id": -1,
                "code": "CYP",
                "name": "Current Year Profit / Loss",
                "parent_id": None,
                "account_type": "EQUITY",
                "is_group": False,
                "amount": current_year_profit,
                "children": [],
            }
        )

        assets = self.build_tree(assets_raw)
        liabilities = self.build_tree(liabilities_raw)
        equity = self.build_tree(equity_raw)

        total_assets = self.calculate_total(assets)
        total_liabilities = self.calculate_total(liabilities)
        total_equity = self.calculate_total(equity)

        difference = round(
            total_assets - (total_liabilities + total_equity),
            2,
        )

        is_balanced = round(difference, 2) == 0

        return {
            "success": True,
            "assets": assets,
            "liabilities": liabilities,
            "equity": equity,
            "current_year_profit": current_year_profit,
            "total_assets": total_assets,
            "total_liabilities": total_liabilities,
            "total_equity": total_equity,
            "difference": difference,
            "is_balanced": is_balanced,
        }