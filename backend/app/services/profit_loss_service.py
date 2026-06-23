# backend/app/services/profit_loss_service.py
from datetime import date
from decimal import Decimal
from typing import Dict, Any

from sqlalchemy.orm import Session

from app.repositories.profit_loss_repo import ProfitLossRepository


class ProfitLossService:

    @staticmethod
    def get_profit_loss(
        db: Session,
        from_date: date,
        to_date: date,
        company_id: int
    ) -> Dict[str, Any]:

        rows = ProfitLossRepository.get_profit_loss_data(
            db=db,
            from_date=from_date,
            to_date=to_date,
            company_id=company_id
        )

        income = []
        cost_of_goods_sold = []
        operating_expenses = []
        other_income = []
        other_expenses = []

        total_income = Decimal("0")
        total_cogs = Decimal("0")
        total_operating_expenses = Decimal("0")
        total_other_income = Decimal("0")
        total_other_expenses = Decimal("0")

        for row in rows:
            debit = Decimal(str(row.get("total_debit") or 0))
            credit = Decimal(str(row.get("total_credit") or 0))

            # Fixed: Using correct column names from the query
            root_type = (row.get("account_type") or "").upper()
            account_name = (row.get("account_name") or "").lower()
            account_code = row.get("account_code") or row.get("code")

            # ─────────────────────────────
            # Income accounts
            # ─────────────────────────────
            if root_type == "INCOME":
                amount = credit - debit

                account = {
                    "id": row["id"],
                    "code": account_code,
                    "name": row.get("account_name"),
                    "amount": float(round(amount, 2)),
                    "children": []
                }

                # Other income detection
                if any(keyword in account_name for keyword in [
                    "exchange gain", "interest income", "other income"
                ]):
                    other_income.append(account)
                    total_other_income += amount
                else:
                    income.append(account)
                    total_income += amount

            # ─────────────────────────────
            # Expense accounts
            # ─────────────────────────────
            elif root_type == "EXPENSE":
                amount = debit - credit

                account = {
                    "id": row["id"],
                    "code": account_code,
                    "name": row.get("account_name"),
                    "amount": float(round(amount, 2)),
                    "children": []
                }

                # COGS detection
                if any(keyword in account_name for keyword in [
                    "purchase", "cost of goods", "cogs", "direct expense"
                ]):
                    cost_of_goods_sold.append(account)
                    total_cogs += amount

                # Other expense detection
                elif any(keyword in account_name for keyword in [
                    "exchange loss", "interest expense", "other expense"
                ]):
                    other_expenses.append(account)
                    total_other_expenses += amount
                else:
                    operating_expenses.append(account)
                    total_operating_expenses += amount

        # Calculations
        gross_profit = total_income - total_cogs
        operating_profit = gross_profit - total_operating_expenses
        net_profit = operating_profit + total_other_income - total_other_expenses

        return {
            "success": True,
            "income": income,
            "cost_of_goods_sold": cost_of_goods_sold,
            "operating_expenses": operating_expenses,
            "other_income": other_income,
            "other_expenses": other_expenses,
            "gross_profit": float(round(gross_profit, 2)),
            "net_profit": float(round(net_profit, 2)),
            "total_income": float(round(total_income, 2)),
            "total_expenses": float(round(total_cogs + total_operating_expenses + total_other_expenses, 2))
        }