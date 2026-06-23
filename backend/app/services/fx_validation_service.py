# backend/app/services/fx_validation_service.py

from sqlalchemy.orm import Session
from sqlalchemy import text

from app.models.ar.ar_invoice_state import ARInvoiceState
from app.models.ap.ap_invoice_state import APInvoiceState

from app.repositories.fx_account_mapping_repo import FXAccountMappingRepo
from app.services.fx_service import FXService
from app.core.config import settings


class FXValidationService:

    def __init__(self, db: Session):
        self.db = db

    # ───────────────────────────────────────────────
    # GET MODEL
    # ───────────────────────────────────────────────
    def _get_model(self, module: str):
        if module == "AR":
            return ARInvoiceState
        elif module == "AP":
            return APInvoiceState
        else:
            raise Exception("Invalid module")

    # ───────────────────────────────────────────────
    # COMPANY CONTEXT
    # ───────────────────────────────────────────────
    def _get_company_context(self, company_key: int):

        result = self.db.execute(text(f"""
            SELECT cm.currency_code
            FROM {settings.USER_DB_NAME}.company_master c
            JOIN {settings.USER_DB_NAME}.currency_master cm
                ON cm.currency_key = c.default_currency
            WHERE c.company_key = :company_key
        """), {"company_key": company_key}).fetchone()

        if not result:
            raise Exception("Company base currency not found")

        return {
            "base_currency": result[0]
        }

    # ───────────────────────────────────────────────
    # MAIN VALIDATION (FINAL VERSION)
    # ───────────────────────────────────────────────
    def validate(self, module: str, company_key: int, revaluation_date):

        # 🔹 Get base currency
        company_ctx = self._get_company_context(company_key)
        base_currency = company_ctx["base_currency"]

        Model = self._get_model(module)

        # 🔹 Fetch ONLY foreign currency invoices
        invoices = self.db.query(Model).filter(
            Model.outstanding_amount > 0,
            Model.currency_code != base_currency
        ).all()

        missing_fx_rates = set()

        # 🔹 FX Gain/Loss mapping check
        fx_mapping = FXAccountMappingRepo.get_by_module(
            self.db, company_key, module
        )
        fx_mapping_missing = fx_mapping is None

        # 🔹 FX rate check (NON-BLOCKING)
        for inv in invoices:
            rate = FXService.get_rate_db_only(
                self.db,
                inv.currency_code,
                revaluation_date,
                company_key
            )

            if not rate:
                missing_fx_rates.add(inv.currency_code)

        has_forex_data = len(invoices) > 0

        # ───────────────────────────────────────────────
        # FINAL RESPONSE (IMPORTANT CHANGES)
        # ───────────────────────────────────────────────
        return {
            "module": module,
            "company_key": company_key,
            "base_currency": base_currency,

            # 🔹 Core stats
            "total_invoices": len(invoices),
            "has_forex_data": has_forex_data,
            "impacted_invoices": len(invoices),

            # 🔹 FX rates (INFO ONLY — NOT BLOCKING)
            "missing_fx_rates": [
                {
                    "currency": currency,
                    "date": str(revaluation_date)
                }
                for currency in missing_fx_rates
            ],

            # 🔹 FX mapping (BLOCKING)
            "fx_mapping_missing": fx_mapping_missing,

            # 🔥 KEY CHANGE: READY DOES NOT DEPEND ON FX RATES
            "ready": (
                has_forex_data
                and not fx_mapping_missing
            ),

            # 🔹 Additional UX flags
            "auto_fetching_rates": len(missing_fx_rates) > 0,

            # 🔹 Message (UI-friendly)
            "message": (
                "No foreign currency invoices found"
                if not has_forex_data else
                "FX mapping missing — please configure Gain/Loss accounts"
                if fx_mapping_missing else
                "Fetching latest exchange rates..."
                if len(missing_fx_rates) > 0 else
                "Ready for FX revaluation"
            )
        }