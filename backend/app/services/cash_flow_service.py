# backend/app/services/cash_flow_service.py
from app.repositories.cash_flow_repo import CashFlowRepository


class CashFlowService:

    def __init__(self, db):
        self.repo = CashFlowRepository(db)

    def detect_activity_type(self, account_name: str, account_type: str) -> str:
        name = account_name.lower().strip()

        # Cash & Bank Accounts → Handled separately for opening/closing
        if any(kw in name for kw in ["cash in hand", "bank", "petty cash"]):
            return "cash"

        # Investing Activities
        if any(kw in name for kw in ["fixed asset", "property", "plant", "equipment", "vehicle", 
                                     "furniture", "building", "land", "investment", "machinery"]):
            return "investing"

        # Financing Activities
        if any(kw in name for kw in ["capital", "loan", "borrow", "drawings", "dividend", "share capital", "equity"]):
            return "financing"

        # Everything else (Sales, Purchases, Debtors, Creditors, Expenses, Taxes) → Operating
        return "operating"

    def generate_cash_flow(self, company_id: int, from_date, to_date):
        from app.schemas.cash_flow import CashFlowResponse, CashFlowNode

        rows = self.repo.get_cash_flow_entries(
            company_id=company_id,
            from_date=from_date,
            to_date=to_date,
        )

        operating = []
        investing = []
        financing = []

        total_inflow = 0.0
        total_outflow = 0.0

        for row in rows:
            debit = float(row.debit or 0)
            credit = float(row.credit or 0)
            inflow = round(debit, 2)
            outflow = round(credit, 2)
            net = round(inflow - outflow, 2)

            activity = self.detect_activity_type(row.name, getattr(row, 'account_type', ''))

            node = {
                "id": row.id,
                "code": row.code,
                "name": row.name,
                "inflow": inflow,
                "outflow": outflow,
                "net": net,
                "level": 1,
                "isGroup": False,
                "activity": activity,
                "children": [],
            }

            total_inflow += debit
            total_outflow += credit

            if activity == "operating":
                operating.append(node)
            elif activity == "investing":
                investing.append(node)
            elif activity == "financing":
                financing.append(node)
            # "cash" accounts are skipped from activities

        opening = self.repo.get_opening_cash_balance(company_id=company_id, from_date=from_date)
        net_cash_flow = total_inflow - total_outflow
        closing = opening + net_cash_flow

        return CashFlowResponse(
            success=True,
            opening_cash_balance=round(opening, 2),
            operating_activities=[CashFlowNode(**x) for x in self.build_group("OA", "Operating Activities", operating, "operating")],
            investing_activities=[CashFlowNode(**x) for x in self.build_group("IA", "Investing Activities", investing, "investing")],
            financing_activities=[CashFlowNode(**x) for x in self.build_group("FA", "Financing Activities", financing, "financing")],
            total_inflow=round(total_inflow, 2),
            total_outflow=round(total_outflow, 2),
            net_cash_flow=round(net_cash_flow, 2),
            closing_cash_balance=round(closing, 2),
            is_balanced=True,
        )

    def build_group(self, code: str, name: str, items: list, activity: str):
        if not items:
            return []
        total_in = sum(item["inflow"] for item in items)
        total_out = sum(item["outflow"] for item in items)
        net = total_in - total_out

        return [{
            "id": 0,
            "code": code,
            "name": name,
            "inflow": round(total_in, 2),
            "outflow": round(total_out, 2),
            "net": round(net, 2),
            "level": 0,
            "isGroup": True,
            "activity": activity,
            "children": items,
        }]