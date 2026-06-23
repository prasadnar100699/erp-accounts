# backend/app/services/fx_service.py
from datetime import datetime
import requests
from app.core.config import settings
from sqlalchemy.orm import Session
from sqlalchemy import text
from app.core.config import settings
from app.db.purchase_db_session import get_purchase_db
from app.db.sales_db_session import get_sales_db
from app.db.get_user_db import get_user_db
from app.models.accounting.fx_rate_history import FXRateHistory
from sqlalchemy import text
from app.models.accounting.fx_daily_rate import FXDailyRate
from app.models.accounting.fx_rate_history import FXRateHistory
from app.services.coa_service import ensure_supplier_ledger


class FXService:

    def __init__(self, db: Session):
        self.db = db

    # ==========================================================
    # MAIN
    # ==========================================================
    def get_invoices(self, module: str, skip: int = 0, limit: int = 20):
        module = module.upper()

        if module == "AP":
            return self._get_ap_invoices(skip=skip, limit=limit)
        if module == "AR":
            return self._get_ar_invoices(skip=skip, limit=limit)

        raise Exception("Invalid module. Use AP or AR")

    # ==========================================================
    # AP INVOICES
    # ==========================================================
    def _get_ap_invoices(self, skip: int = 0, limit: int = 20):
        # First get total count
        total_query = text("SELECT COUNT(*) FROM ap_invoice_state")
        total = self.db.execute(total_query).scalar()

        rows = self.db.execute(text("""
            SELECT
                source_invoice_id,
                supplier_key,
                invoice_number,
                invoice_date,
                currency_code,
                total_amount,
                outstanding_amount,
                invoice_fx_rate,
                payment_fx_rate,
                payment_date,
                status
            FROM ap_invoice_state
            ORDER BY invoice_date DESC
            LIMIT :limit OFFSET :skip
        """), {"skip": skip, "limit": limit}).fetchall()

        purchase_db = next(get_purchase_db())
        result = []
        LOCAL_CURRENCY = (settings.FX_API_BASE or "BIF").upper()

        for row in rows:
            supplier = purchase_db.execute(text("""
                SELECT supplier_name
                FROM supplier_master
                WHERE supplier_key = :supplier_key
            """), {"supplier_key": row.supplier_key}).fetchone()

            total_amount = float(row.total_amount or 0)
            outstanding_amount = float(row.outstanding_amount or 0)
            paid_amount = total_amount - outstanding_amount

            if outstanding_amount <= 0:
                invoice_status = "PAID"
            elif paid_amount > 0:
                invoice_status = "PARTIAL"
            else:
                invoice_status = "OPEN"

            if row.currency_code == LOCAL_CURRENCY:
                rate_status = "LOCAL_CURRENCY"
            elif row.invoice_fx_rate:
                rate_status = "COMPLETE"
            else:
                rate_status = "MISSING_INVOICE"

            result.append({
                "invoice_id": row.source_invoice_id,
                "invoice_no": row.invoice_number,
                "supplier_name": supplier[0] if supplier else None,
                "currency": row.currency_code,
                "invoice_date": row.invoice_date,
                "payment_date": row.payment_date,
                "invoice_amount": total_amount,
                "paid_amount": paid_amount,
                "outstanding_amount": outstanding_amount,
                "invoice_fx_rate": 1.0 if row.currency_code == LOCAL_CURRENCY else (float(row.invoice_fx_rate) if row.invoice_fx_rate else None),
                "payment_fx_rate": 1.0 if row.currency_code == LOCAL_CURRENCY else (float(row.payment_fx_rate) if row.payment_fx_rate else None),
                "rate_completeness": rate_status,
                "status": invoice_status
            })

        purchase_db.close()

        return {
            "module": "AP",
            "local_currency": LOCAL_CURRENCY,
            "total": total,
            "data": result
        }

    # ==========================================================
    # AR INVOICES
    # ==========================================================
    def _get_ar_invoices(self, skip: int = 0, limit: int = 20):
        total_query = text("SELECT COUNT(*) FROM ar_invoice_state")
        total = self.db.execute(total_query).scalar()

        rows = self.db.execute(text("""
            SELECT
                source_invoice_id,
                client_id,
                invoice_no,
                invoice_date,
                currency_code,
                invoice_amount,
                received_amount,
                outstanding_amount,
                exchange_rate,
                payment_status
            FROM ar_invoice_state
            ORDER BY invoice_date DESC
            LIMIT :limit OFFSET :skip
        """), {"skip": skip, "limit": limit}).fetchall()

        sales_db = next(get_sales_db())
        result = []
        LOCAL_CURRENCY = "BIF"

        for row in rows:
            customer = sales_db.execute(text("""
                SELECT client_name
                FROM client_master
                WHERE client_id = :client_id
            """), {"client_id": row.client_id}).fetchone()

            payment = self.db.execute(text("""
                SELECT MAX(receipt_date) AS payment_date, MAX(payment_rate) AS payment_rate
                FROM ar_receipts
                WHERE source_invoice_id = :invoice_id
            """), {"invoice_id": row.source_invoice_id}).fetchone()

            invoice_amount = float(row.invoice_amount or 0)
            received_amount = float(row.received_amount or 0)
            outstanding_amount = float(row.outstanding_amount or 0)

            if outstanding_amount == 0:
                invoice_status = "PAID"
            elif received_amount > 0:
                invoice_status = "PARTIAL"
            else:
                invoice_status = "OPEN"

            if row.currency_code == LOCAL_CURRENCY:
                rate_status = "LOCAL_CURRENCY"
            elif row.exchange_rate is not None:
                rate_status = "COMPLETE"
            else:
                rate_status = "MISSING_INVOICE"

            result.append({
                "invoice_id": row.source_invoice_id,
                "invoice_no": row.invoice_no,
                "supplier_name": customer[0] if customer else None,
                "currency": row.currency_code,
                "invoice_date": row.invoice_date,
                "payment_date": payment.payment_date if payment and payment.payment_date else None,
                "invoice_amount": invoice_amount,
                "paid_amount": received_amount,
                "outstanding_amount": outstanding_amount,
                "invoice_fx_rate": 1 if row.currency_code == LOCAL_CURRENCY else float(row.exchange_rate or 0),
                "payment_fx_rate": 1 if row.currency_code == LOCAL_CURRENCY else (float(payment.payment_rate) if payment and getattr(payment, 'payment_rate', None) else None),
                "rate_completeness": rate_status,
                "status": invoice_status
            })

        sales_db.close()

        return {
            "module": "AR",
            "local_currency": LOCAL_CURRENCY,
            "total": total,
            "data": result
        }

    # =========================================================
    #  DAILY RATE SETUP
    # =========================================================
    def get_daily_rates(self, company_key: int | None = None, skip: int = 0, limit: int = 20):
        """
        Get daily exchange rates with pagination.
        company_key is accepted but ignored (as per requirement).
        """
        query = text("""
            SELECT
                rate_id,
                rate_date,
                currency_code,
                exchange_rate,
                created_at
            FROM fx_daily_rates
            ORDER BY rate_date DESC, currency_code
            LIMIT :limit OFFSET :skip
        """)

        rows = self.db.execute(query, {"skip": skip, "limit": limit}).fetchall()

        # Get total count
        total_query = text("SELECT COUNT(*) FROM fx_daily_rates")
        total = self.db.execute(total_query).scalar()

        return {
            "success": True,
            "data": [
                {
                    "rate_id": row.rate_id,
                    "rate_date": str(row.rate_date),
                    "currency": row.currency_code,
                    "rate": float(row.exchange_rate),
                    "source": "Manual",
                    "created_by": "",
                    "created_at": str(row.created_at) if row.created_at else None,
                }
                for row in rows
            ],
            "total": total,
            "skip": skip,
            "limit": limit
        }
    
    # ========================================================
    # SAVE DAILY RATES
    # ========================================================
    def save_daily_rates_bulk(
    self,
    rate_date: str,
    rates: list
    ):
        LOCAL_CURRENCY = "BIF"
        if not rates:
            raise Exception(
                "No exchange rates supplied"
            )

        saved_count = 0

        for row in rates:

            currency_code = (
                row.currency.upper().strip()
            )

            exchange_rate = float(row.rate)

            # =====================================
            # Local Currency
            # =====================================
            if currency_code == LOCAL_CURRENCY:
                exchange_rate = 1

            # =====================================
            # Validation
            # =====================================
            if exchange_rate <= 0:
                raise Exception(
                    f"Invalid exchange rate for {currency_code}"
                )

            self.db.execute(text("""
                INSERT INTO fx_daily_rates
                (
                    rate_date,
                    currency_code,
                    exchange_rate
                )
                VALUES
                (
                    :rate_date,
                    :currency_code,
                    :exchange_rate
                )
                ON DUPLICATE KEY UPDATE
                    exchange_rate = VALUES(exchange_rate),
                    updated_at = NOW()
            """), {
                "rate_date": rate_date,
                "currency_code": currency_code,
                "exchange_rate": exchange_rate
            })

            saved_count += 1

        self.db.commit()

        return {
            "success": True,
            "message": "Daily rates saved successfully",
            "local_currency": LOCAL_CURRENCY,
            "count": saved_count
        }

    # ========================================================
    # LIVE DAILY RATES
    # ========================================================
    def get_live_daily_rates(self):
        if not settings.FX_API_ENABLED:
            raise Exception("FX API disabled")

        LOCAL_CURRENCY = (
            settings.FX_API_BASE or "BIF"
        ).upper()

        try:
            response = requests.get(
                f"{settings.FX_API_URL}/{LOCAL_CURRENCY}",
                timeout=30
            )

            response.raise_for_status()

            data = response.json()

            rates = data.get("rates", {})

        except Exception as ex:
            raise Exception(
                f"Unable to fetch live FX rates: {str(ex)}"
            )

        # =====================================
        # GET CURRENCIES FROM USER DATABASE
        # =====================================
        currencies = self._get_active_currencies()

        result = []

        for rowData in currencies:

            currency_code = (
                rowData.currency_code or ""
            ).strip().upper()

            currency_name = (
                rowData.currency_name or ""
            ).strip()

            # =====================================
            # LOCAL CURRENCY
            # =====================================
            if currency_code == LOCAL_CURRENCY:

                result.append({
                    "currency": currency_code,
                    "currency_name": currency_name,
                    "is_local_currency": True,
                    "live_rate": 1.0
                })

                continue

            # =====================================
            # GET RATE FROM API
            # =====================================
            api_rate = rates.get(currency_code)

            if api_rate is None:

                live_rate = None

            else:

                try:

                    api_rate = float(api_rate)

                    if api_rate > 0:

                        # Example:
                        # API: 1 BIF = 0.000335 USD
                        # Needed: 1 USD = 2985.07 BIF
                        live_rate = round(
                            1 / api_rate,
                            6
                        )

                    else:

                        live_rate = None

                except Exception:

                    live_rate = None

            result.append({
                "currency": currency_code,
                "currency_name": currency_name,
                "is_local_currency": False,
                "live_rate": live_rate
            })

        return {
            "success": True,
            "local_currency": LOCAL_CURRENCY,
            "base_currency": LOCAL_CURRENCY,
            "provider": "open.er-api.com",
            "updated_at": data.get(
                "time_last_update_utc"
            ),
            "currencies": result
        }

    def _get_active_currencies(self):
        user_db = next(get_user_db())

        try:
            currencies = user_db.execute(text("""
                SELECT
                    currency_code,
                    currency_name
                FROM alchem_user_service.currency_master
                WHERE delete_flag = 0
                AND active_status = 1
                ORDER BY currency_code
            """)).fetchall()

            return currencies

        finally:
            user_db.close()


    
    # =========================================================
    # Invoice Suggestion Rates
    # ========================================================= 
    def get_suggested_rate(
        self,
        currency: str,
        rate_date: str
    ):
        currency = currency.upper().strip()
        # =====================================
        # CHECK SAVED DAILY RATE
        # =====================================
        row = self.db.execute(text("""
            SELECT
                exchange_rate
            FROM fx_daily_rates
            WHERE currency_code = :currency
            AND rate_date = :rate_date
            LIMIT 1
        """), {
            "currency": currency,
            "rate_date": rate_date
        }).fetchone()

        if row:
            return {
                "success": True,
                "currency": currency,
                "rate_date": rate_date,
                "source": "DATABASE",
                "suggested_rate": float(
                    row.exchange_rate
                )
            }
        # =====================================
        # FALLBACK TO LIVE API
        # =====================================
        try:
            LOCAL_CURRENCY = (
                settings.FX_API_BASE or "BIF"
            ).upper()

            response = requests.get(
                f"{settings.FX_API_URL}/{LOCAL_CURRENCY}",
                timeout=30
            )
            response.raise_for_status()
            data = response.json()
            api_rate = data.get(
                "rates",
                {}
            ).get(currency)
            live_rate = None
            if api_rate:
                api_rate = float(api_rate)
                if api_rate > 0:

                    live_rate = round(
                        1 / api_rate,
                        6
                    )
            return {
                "success": True,
                "currency": currency,
                "rate_date": rate_date,
                "source": "LIVE_API",
                "suggested_rate": live_rate
            }
        except Exception:
            return {
                "success": True,
                "currency": currency,
                "rate_date": rate_date,
                "source": "NONE",
                "suggested_rate": None
            }
        

# ==========================================================
# INVOICE / PAYMENT FX RATE
# ==========================================================
    def add_rate(
        self,
        invoice_id=None,
        currency=None,
        rate=None,
        rate_type="INVOICE",
        payment_date=None,
        notes=None,
        company_key=None,
        changed_by=None
    ):
        rate_type = (rate_type or "INVOICE").upper()

        if rate is None or float(rate) <= 0:
            raise Exception("Invalid exchange rate")

        # =====================================================
        # INVOICE FX RATE
        # =====================================================
        if rate_type == "INVOICE":
            if not invoice_id:
                raise Exception("invoice_id is required for INVOICE rate")

            invoice = self.db.execute(text("""
                SELECT source_invoice_id, currency_code, invoice_fx_rate
                FROM ap_invoice_state
                WHERE source_invoice_id = :invoice_id
            """), {"invoice_id": invoice_id}).fetchone()

            if not invoice:
                raise Exception("Invoice not found")

            old_rate = float(invoice.invoice_fx_rate) if invoice.invoice_fx_rate is not None else None

            if old_rate != float(rate):
                history = FXRateHistory(
                    company_key=company_key or 1,
                    source_type="AP",
                    source_invoice_id=invoice_id,
                    currency_code=invoice.currency_code,
                    rate_type="INVOICE",
                    old_rate=old_rate,
                    new_rate=rate,
                    changed_by=changed_by,
                    change_reason=notes
                )
                self.db.add(history)

            self.db.execute(text("""
                UPDATE ap_invoice_state
                SET invoice_fx_rate = :rate, updated_at = NOW()
                WHERE source_invoice_id = :invoice_id
            """), {"invoice_id": invoice_id, "rate": rate})

        # =====================================================
        # PAYMENT FX RATE
        # =====================================================
        elif rate_type == "PAYMENT":
            if not invoice_id:
                raise Exception("invoice_id is required for PAYMENT rate")

            invoice = self.db.execute(text("""
                SELECT source_invoice_id, currency_code, payment_fx_rate
                FROM ap_invoice_state
                WHERE source_invoice_id = :invoice_id
            """), {"invoice_id": invoice_id}).fetchone()

            if not invoice:
                raise Exception("Invoice not found")

            old_rate = float(invoice.payment_fx_rate) if invoice.payment_fx_rate is not None else None

            if old_rate != float(rate):
                history = FXRateHistory(
                    company_key=company_key or 1,
                    source_type="AP",
                    source_invoice_id=invoice_id,
                    currency_code=invoice.currency_code,
                    rate_type="PAYMENT",
                    old_rate=old_rate,
                    new_rate=rate,
                    changed_by=changed_by,
                    change_reason=notes
                )
                self.db.add(history)

            self.db.execute(text("""
                UPDATE ap_invoice_state
                SET 
                    payment_fx_rate = :rate,
                    payment_date = COALESCE(:payment_date, payment_date),
                    updated_at = NOW()
                WHERE source_invoice_id = :invoice_id
            """), {
                "invoice_id": invoice_id,
                "rate": rate,
                "payment_date": payment_date
            })

        # =====================================================
        # DAILY REVALUATION RATE
        # =====================================================
        elif rate_type == "REVALUATION":
            if not currency or not payment_date or not company_key:
                raise Exception("currency, payment_date and company_key are required")

            existing_rate = self.db.execute(text("""
                SELECT exchange_rate
                FROM fx_daily_rates
                WHERE company_key = :company_key
                  AND currency_code = :currency
                  AND rate_date = :rate_date
            """), {
                "company_key": company_key,
                "currency": currency.upper().strip(),
                "rate_date": payment_date
            }).fetchone()

            old_rate = float(existing_rate.exchange_rate) if existing_rate else None

            if old_rate != float(rate):
                history = FXRateHistory(
                    company_key=company_key,
                    source_type="DAILY_RATE",
                    source_invoice_id=None,
                    currency_code=currency.upper().strip(),
                    rate_type="REVALUATION",
                    old_rate=old_rate,
                    new_rate=rate,
                    changed_by=changed_by,
                    change_reason=notes
                )
                self.db.add(history)

            # Create / update daily rate
            daily_rate = FXDailyRate(
                company_key=company_key,
                rate_date=payment_date,
                currency_code=currency.upper().strip(),
                exchange_rate=rate
            )
            self.db.merge(daily_rate)

        else:
            raise Exception(f"Invalid rate type: {rate_type}")

        self.db.commit()

        return {
            "success": True,
            "invoice_id": invoice_id,
            "rate_type": rate_type,
            "rate": rate,
            "message": "FX Rate saved successfully"
        }
    
# =========================================================
# FX VALIDATION
# =========================================================
    def validate_fx(
        self,
        module: str,
        revaluation_date: str
    ):
        module = module.upper()

        LOCAL_CURRENCY = (
            settings.FX_API_BASE or "BIF"
        ).upper()

        issues = []

        summary = {
            "invoice_rates_missing": 0,
            "payment_rates_missing": 0,
            "revaluation_rates_missing": 0
        }

        # ==========================================
        # DUPLICATE REVALUATION CHECK
        # ==========================================

        existing_run = self.db.execute(text("""
            SELECT
                id,
                created_at
            FROM fx_revaluation_run
            WHERE module = :module
            AND revaluation_date = :revaluation_date
            AND status = 'POSTED'
            LIMIT 1
        """), {
            "module": module,
            "revaluation_date": revaluation_date
        }).fetchone()

        if existing_run:

            issues.append({
                "type": "DUPLICATE_REVALUATION",
                "message": (
                    f"Revaluation already posted "
                    f"for {module} on {revaluation_date}"
                ),
                "run_id": existing_run.id
            })

        # =====================================================
        # LOAD DAILY RATES
        # =====================================================
        daily_rates = self.db.execute(
            text("""
                SELECT DISTINCT currency_code
                FROM fx_daily_rates
                WHERE rate_date = :rate_date
            """),
            {
                "rate_date": revaluation_date
            }
        ).fetchall()

        available_rates = {
            (r.currency_code or "").upper()
            for r in daily_rates
        }

        # =====================================================
        # AP
        # =====================================================
        if module == "AP":

            invoices = self.db.execute(
                text("""
                    SELECT
                        source_invoice_id,
                        invoice_number,
                        invoice_date,
                        payment_date,
                        currency_code,
                        outstanding_amount,
                        invoice_fx_rate,
                        payment_fx_rate,
                        status
                    FROM ap_invoice_state
                """)
            ).fetchall()

        # =====================================================
        # AR
        # =====================================================
        elif module == "AR":

            invoices = self.db.execute(
                text("""
                    SELECT
                        source_invoice_id,
                        invoice_no AS invoice_number,
                        invoice_date,
                        payment_date,
                        currency_code,
                        outstanding_amount,
                        invoice_fx_rate,
                        payment_fx_rate,
                        payment_status AS status
                    FROM ar_invoice_state
                """)
            ).fetchall()

        else:

            raise Exception(
                "Invalid module"
            )

        # =====================================================
        # TRACK MISSING REVALUATION CURRENCIES
        # =====================================================
        missing_revaluation_currencies = set()

        # =====================================================
        # VALIDATE
        # =====================================================
        for row in invoices:

            currency = (
                row.currency_code or ""
            ).strip().upper()

            if currency == LOCAL_CURRENCY:
                continue

            outstanding_amount = float(
                row.outstanding_amount or 0
            )

            # =================================================
            # INVOICE RATE MISSING
            # =================================================
            if row.invoice_fx_rate is None:

                summary["invoice_rates_missing"] += 1

                issues.append({
                    "invoice_id": row.source_invoice_id,
                    "invoice_no": row.invoice_number,

                    "currency": currency,

                    "invoice_date": row.invoice_date,
                    "payment_date": row.payment_date,

                    "status": row.status,

                    "outstanding_amount": outstanding_amount,

                    "invoice_fx_rate": row.invoice_fx_rate,
                    "payment_fx_rate": row.payment_fx_rate,

                    "required_rate_type": "INVOICE",

                    "type": "INVOICE_RATE",

                    "date": row.invoice_date,

                    "message": "Invoice FX Rate Missing"
                })

            # =================================================
            # PAYMENT RATE MISSING
            # =================================================
            if (
                row.status in (
                    "PAID",
                    "PARTIAL"
                )
                and row.payment_fx_rate is None
            ):

                summary["payment_rates_missing"] += 1

                issues.append({
                    "invoice_id": row.source_invoice_id,
                    "invoice_no": row.invoice_number,

                    "currency": currency,

                    "invoice_date": row.invoice_date,
                    "payment_date": row.payment_date,

                    "status": row.status,

                    "outstanding_amount": outstanding_amount,

                    "invoice_fx_rate": row.invoice_fx_rate,
                    "payment_fx_rate": row.payment_fx_rate,

                    "required_rate_type": "PAYMENT",

                    "type": "PAYMENT_RATE",

                    "date": row.payment_date,

                    "message": "Payment FX Rate Missing"
                })

            # =================================================
            # REVALUATION RATE MISSING
            # =================================================
            if outstanding_amount <= 0:
                continue

            if currency not in available_rates:

                if currency not in missing_revaluation_currencies:

                    missing_revaluation_currencies.add(
                        currency
                    )

                    summary[
                        "revaluation_rates_missing"
                    ] += 1

                    issues.append({
                        "invoice_id": None,
                        "invoice_no": "DAILY RATE",

                        "currency": currency,

                        "invoice_date": None,
                        "payment_date": None,

                        "status": None,

                        "outstanding_amount": None,

                        "invoice_fx_rate": None,
                        "payment_fx_rate": None,

                        "required_rate_type": "REVALUATION",

                        "type": "REVALUATION_RATE",

                        "date": revaluation_date,

                        "message":
                            f"Daily Revaluation Rate Missing for {currency}"
                    })

        # =====================================================
        # RESULT
        # =====================================================
        return {
            "success": True,
            "module": module,
            "revaluation_date": revaluation_date,

            "passed": len(issues) == 0,

            "total_issues": len(issues),

            "summary": summary,

            "issues": issues
        }


# =========================================================
# FX REVALUATION PREVIEW
# =========================================================
    def get_revaluation_preview(
    self,
    revaluation_date: str,
    module: str = "AP"
    ):
        LOCAL_CURRENCY = "BIF"

        existing_run = self.db.execute(text("""
            SELECT id
            FROM fx_revaluation_run
            WHERE module = 'AP'
            AND revaluation_date = :date
            AND status = 'POSTED'
            LIMIT 1
        """), {
            "date": revaluation_date
        }).fetchone()

        if existing_run:
            raise Exception(
                f"Revaluation already posted for {revaluation_date}"
            )

        invoices = self.db.execute(text("""
            SELECT
                source_invoice_id,
                invoice_number,
                supplier_key,

                invoice_date,
                payment_date,

                currency_code,

                total_amount,
                outstanding_amount,

                invoice_fx_rate,
                payment_fx_rate,

                status

            FROM ap_invoice_state

            WHERE currency_code <> :local_currency
            AND invoice_fx_rate IS NOT NULL
            AND payment_fx_rate IS NOT NULL
        """), {
            "local_currency": LOCAL_CURRENCY
        }).fetchall()

        valid_items = []

        total_gain = 0
        total_loss = 0

        for row in invoices:

            invoice_rate = float(
                row.invoice_fx_rate
            )

            payment_rate = float(
                row.payment_fx_rate
            )

            invoice_amount = float(
                row.total_amount or 0
            )

            supplier_account_id = ensure_supplier_ledger(
                db=self.db,
                supplier_key=int(row.supplier_key)
            )

            realized_fx = (
                invoice_amount *
                (
                    payment_rate -
                    invoice_rate
                )
            )

            if round(realized_fx, 2) == 0:
                continue

            if realized_fx > 0:

                impact = "LOSS"

                total_loss += abs(
                    realized_fx
                )

            else:

                impact = "GAIN"

                total_gain += abs(
                    realized_fx
                )

            valid_items.append({
                "invoice_id":
                    row.source_invoice_id,

                "invoice_no":
                    row.invoice_number,

                "invoice_date":
                    row.invoice_date,

                "payment_date":
                    row.payment_date,

                "supplier_key":
                    row.supplier_key,

                "supplier_account_id":
                    supplier_account_id,

                "currency":
                    row.currency_code,

                "invoice_amount":
                    round(invoice_amount, 2),

                "paid_amount":
                    round(invoice_amount, 2),

                "invoice_fx_rate":
                    invoice_rate,

                "payment_fx_rate":
                    payment_rate,

                "realized_fx":
                    round(realized_fx, 2),

                "impact":
                    impact
            })

        return {
            "success": True,

            "module": "AP",

            "revaluation_date":
                revaluation_date,

            "base_currency":
                LOCAL_CURRENCY,

            "revaluable_count":
                len(valid_items),

            "incomplete_count":
                0,

            "summary": {
                "total_gain":
                    round(total_gain, 2),

                "total_loss":
                    round(total_loss, 2),

                "net_effect":
                    round(
                        total_gain -
                        total_loss,
                        2
                    )
            },

            "revaluable_items":
                valid_items,

            "incomplete_items": []
        }

# =========================================================
# FX REVALUATION ACCOUNTING PREVIEW
# =========================================================
    def get_revaluation_accounting_preview(
    self,
    revaluation_date: str
    ):

        preview = self.get_revaluation_preview(
            revaluation_date
        )

        mapping = self.db.execute(text("""
            SELECT
                gain_account_id,
                loss_account_id
            FROM fx_account_mapping
            WHERE module = 'AP'
            LIMIT 1
        """)).fetchone()

        if not mapping:
            raise Exception(
                "FX Account Mapping not configured for AP"
            )

        gain_account_id = mapping.gain_account_id
        loss_account_id = mapping.loss_account_id

        gain_account = self.db.execute(text("""
            SELECT
                id,
                code,
                name
            FROM chart_of_accounts
            WHERE id = :id
            LIMIT 1
        """), {
            "id": gain_account_id
        }).fetchone()

        loss_account = self.db.execute(text("""
            SELECT
                id,
                code,
                name
            FROM chart_of_accounts
            WHERE id = :id
            LIMIT 1
        """), {
            "id": loss_account_id
        }).fetchone()

        accounting_lines = []

        total_gain = 0
        total_loss = 0

        for item in preview["revaluable_items"]:

            amount = abs(
                float(
                    item["realized_fx"]
                )
            )

            if amount == 0:
                continue

            # =====================================
            # REALIZED FX LOSS
            # =====================================
            if item["impact"] == "LOSS":

                total_loss += amount

                accounting_lines.append({
                    "invoice_id":
                        item["invoice_id"],

                    "invoice_no":
                        item["invoice_no"],

                    "account_id":
                        loss_account_id,

                    "account_code":
                        loss_account.code
                        if loss_account else None,

                    "account_name":
                        loss_account.name
                        if loss_account else "Exchange Loss",

                    "entry_type":
                        "DR",

                    "debit":
                        round(amount, 2),

                    "credit":
                        0,

                    "description":
                        f"Realized FX Loss - "
                        f"{item['invoice_no']}"
                })

            # =====================================
            # REALIZED FX GAIN
            # =====================================
            else:

                total_gain += amount

                accounting_lines.append({
                    "invoice_id":
                        item["invoice_id"],

                    "invoice_no":
                        item["invoice_no"],

                    "account_id":
                        gain_account_id,

                    "account_code":
                        gain_account.code
                        if gain_account else None,

                    "account_name":
                        gain_account.name
                        if gain_account else "Exchange Gain",

                    "entry_type":
                        "CR",

                    "debit":
                        0,

                    "credit":
                        round(amount, 2),

                    "description":
                        f"Realized FX Gain - "
                        f"{item['invoice_no']}"
                })

        return {
            "success": True,

            "module": "AP",

            "revaluation_date":
                revaluation_date,

            "base_currency":
                preview["base_currency"],

            "summary":
                preview["summary"],

            "revaluable_count":
                preview["revaluable_count"],

            "gain_account": {
                "id":
                    gain_account_id,

                "code":
                    gain_account.code
                    if gain_account else None,

                "name":
                    gain_account.name
                    if gain_account else None
            },

            "loss_account": {
                "id":
                    loss_account_id,

                "code":
                    loss_account.code
                    if loss_account else None,

                "name":
                    loss_account.name
                    if loss_account else None
            },

            "accounting_lines":
                accounting_lines,

            "accounting_summary": {
                "total_gain":
                    round(total_gain, 2),

                "total_loss":
                    round(total_loss, 2),

                "net_effect":
                    round(
                        total_gain -
                        total_loss,
                        2
                    )
            }
        }


# =========================================================
# FX REVALUATION POSTING
# =========================================================
    def post_revaluation(
    self,
    revaluation_date: str
    ):

        COMPANY_ID = 1
        MODULE = "AP"

        existing_run = self.db.execute(text("""
            SELECT id
            FROM fx_revaluation_run
            WHERE module = :module
            AND revaluation_date = :revaluation_date
            AND status = 'POSTED'
            LIMIT 1
        """), {
            "module": MODULE,
            "revaluation_date": revaluation_date
        }).fetchone()

        if existing_run:
            raise Exception(
                f"FX already posted for {revaluation_date}"
            )

        preview = self.get_revaluation_preview(
            revaluation_date=revaluation_date
        )

        accounting = self.get_revaluation_accounting_preview(
            revaluation_date=revaluation_date
        )

        run_result = self.db.execute(text("""
            INSERT INTO fx_revaluation_run
            (
                company_key,
                module,
                revaluation_date,
                total_gain,
                total_loss,
                status
            )
            VALUES
            (
                :company_key,
                :module,
                :revaluation_date,
                :total_gain,
                :total_loss,
                'POSTED'
            )
        """), {
            "company_key": COMPANY_ID,
            "module": MODULE,
            "revaluation_date": revaluation_date,
            "total_gain":
                preview["summary"]["total_gain"],
            "total_loss":
                preview["summary"]["total_loss"]
        })

        run_id = run_result.lastrowid

        voucher_no = (
            f"FX-AP-"
            f"{revaluation_date.replace('-', '')}"
        )

        journal_result = self.db.execute(text("""
            INSERT INTO journal_entries
            (
                date,
                description,
                company_id,
                currency,
                voucher_type,
                voucher_number,
                reference_type,
                reference_number,
                is_posted,
                is_system_generated
            )
            VALUES
            (
                :date,
                :description,
                :company_id,
                'BIF',
                'FX_REVAL',
                :voucher_number,
                'FX_REVALUATION',
                :reference_number,
                1,
                1
            )
        """), {
            "date": revaluation_date,
            "description":
                f"FX Revaluation {revaluation_date}",
            "company_id": COMPANY_ID,
            "voucher_number": voucher_no,
            "reference_number": voucher_no
        })

        journal_id = journal_result.lastrowid

        for line in accounting["accounting_lines"]:

            self.db.execute(text("""
                INSERT INTO journal_lines
                (
                    journal_id,
                    account_id,
                    debit,
                    credit,
                    line_description
                )
                VALUES
                (
                    :journal_id,
                    :account_id,
                    :debit,
                    :credit,
                    :description
                )
            """), {
                "journal_id": journal_id,
                "account_id": line["account_id"],
                "debit": line["debit"],
                "credit": line["credit"],
                "description": line["description"]
            })

            self.db.execute(text("""
                INSERT INTO general_ledger_entries
                (
                    posting_date,
                    account_id,
                    debit,
                    credit,
                    company_id,
                    currency,
                    reference_type,
                    reference_id,
                    reference_number,
                    description,
                    journal_entry_id
                )
                VALUES
                (
                    NOW(),
                    :account_id,
                    :debit,
                    :credit,
                    :company_id,
                    'BIF',
                    'FX_REVALUATION',
                    :run_id,
                    :reference_number,
                    :description,
                    :journal_id
                )
            """), {
                "account_id":
                    line["account_id"],
                "debit":
                    line["debit"],
                "credit":
                    line["credit"],
                "company_id":
                    COMPANY_ID,
                "run_id":
                    run_id,
                "reference_number":
                    voucher_no,
                "description":
                    line["description"],
                "journal_id":
                    journal_id
            })

        for item in preview["revaluable_items"]:

            self.db.execute(text("""
                INSERT INTO fx_revaluation_lines
                (
                    run_id,
                    source_invoice_id,
                    party_key,
                    old_rate,
                    new_rate,
                    foreign_amount,
                    variance
                )
                VALUES
                (
                    :run_id,
                    :invoice_id,
                    :party_key,
                    :old_rate,
                    :new_rate,
                    :foreign_amount,
                    :variance
                )
            """), {
                "run_id":
                    run_id,

                "invoice_id":
                    item["invoice_id"],

                "party_key":
                    item["supplier_key"],

                "old_rate":
                    item["invoice_fx_rate"],

                "new_rate":
                    item["payment_fx_rate"],

                "foreign_amount":
                    item["invoice_amount"],

                "variance":
                    abs(item["realized_fx"])
            })

        self.db.commit()

        return {
            "success": True,
            "run_id": run_id,
            "journal_id": journal_id,
            "voucher_number": voucher_no,
            "message":
                "FX Revaluation posted successfully"
        }


# =========================================================
# FX REVALUATION REVERSAL
# =========================================================
    def reverse_revaluation(
        self,
        run_id: int
    ):

        run = self.db.execute(text("""
            SELECT *
            FROM fx_revaluation_run
            WHERE id = :id
            LIMIT 1
        """), {
            "id": run_id
        }).fetchone()

        if not run:
            raise Exception(
                "Revaluation run not found"
            )

        if getattr(run, "reversed", 0):
            raise Exception(
                "Revaluation already reversed"
            )

        journal = self.db.execute(text("""
            SELECT *
            FROM journal_entries
            WHERE reference_type = 'FX_REVALUATION'
            AND voucher_number = :voucher_no
            LIMIT 1
        """), {
            "voucher_no":
                f"FX-AP-{str(run.revaluation_date).replace('-', '')}"
        }).fetchone()

        if not journal:
            raise Exception(
                "Original journal not found"
            )

        reversal_voucher = (
            f"FXREV-{run_id}"
        )

        result = self.db.execute(text("""
            INSERT INTO journal_entries
            (
                date,
                description,
                currency,
                exchange_rate,
                reference_type,
                reference_id,
                voucher_type,
                voucher_number,
                is_posted,
                is_system_generated,
                posted_at
            )
            VALUES
            (
                CURDATE(),
                :description,
                'BIF',
                1,
                'FX_REVALUATION_REVERSAL',
                :reference_id,
                'JV',
                :voucher_number,
                1,
                1,
                NOW()
            )
        """), {
            "description":
                f"FX Revaluation Reversal "
                f"Run #{run_id}",

            "reference_id":
                run_id,

            "voucher_number":
                reversal_voucher
        })

        reversal_journal_id = result.lastrowid

        lines = self.db.execute(text("""
            SELECT *
            FROM journal_lines
            WHERE journal_id = :journal_id
        """), {
            "journal_id": journal.id
        }).fetchall()

        for line in lines:

            self.db.execute(text("""
                INSERT INTO journal_lines
                (
                    journal_id,
                    fiscal_period_id,
                    account_id,
                    debit,
                    credit,
                    line_description
                )
                VALUES
                (
                    :journal_id,
                    :fiscal_period_id,
                    :account_id,
                    :debit,
                    :credit,
                    :description
                )
            """), {
                "journal_id":
                    reversal_journal_id,

                "fiscal_period_id":
                    line.fiscal_period_id,

                "account_id":
                    line.account_id,

                "debit":
                    float(line.credit),

                "credit":
                    float(line.debit),

                "description":
                    f"Reversal - "
                    f"{line.line_description}"
            })

        gl_entries = self.db.execute(text("""
            SELECT *
            FROM general_ledger_entries
            WHERE journal_entry_id = :journal_id
        """), {
            "journal_id": journal.id
        }).fetchall()

        for gl in gl_entries:

            self.db.execute(text("""
                INSERT INTO general_ledger_entries
                (
                    posting_date,
                    account_id,
                    fiscal_period_id,
                    debit,
                    credit,
                    company_id,
                    branch_id,
                    currency,
                    exchange_rate,
                    reference_type,
                    reference_id,
                    reference_number,
                    description,
                    journal_entry_id,
                    created_at
                )
                VALUES
                (
                    NOW(),
                    :account_id,
                    :fiscal_period_id,
                    :debit,
                    :credit,
                    :company_id,
                    :branch_id,
                    :currency,
                    :exchange_rate,
                    'FX_REVALUATION_REVERSAL',
                    :reference_id,
                    :reference_number,
                    :description,
                    :journal_entry_id,
                    NOW()
                )
            """), {
                "account_id":
                    gl.account_id,

                "fiscal_period_id":
                    gl.fiscal_period_id,

                "debit":
                    float(gl.credit),

                "credit":
                    float(gl.debit),

                "company_id":
                    gl.company_id,

                "branch_id":
                    gl.branch_id,

                "currency":
                    gl.currency,

                "exchange_rate":
                    gl.exchange_rate,

                "reference_id":
                    run_id,

                "reference_number":
                    reversal_voucher,

                "description":
                    f"Reversal - "
                    f"{gl.description}",

                "journal_entry_id":
                    reversal_journal_id
            })

        self.db.execute(text("""
            UPDATE fx_revaluation_run
            SET
                reversed = 1,
                status = 'REVERSED',
                reversed_at = NOW(),
                reversal_journal_id = :journal_id
            WHERE id = :run_id
        """), {
            "journal_id": reversal_journal_id,
            "run_id": run_id
        })

        self.db.commit()

        return {
            "success": True,
            "run_id": run_id,
            "reversal_journal_id":
                reversal_journal_id,
            "voucher_number":
                reversal_voucher,
            "message":
                "FX Revaluation reversed successfully"
        }


# =========================================================
# FX HISTORY
# =========================================================
    def get_fx_history(self, company_key: int | None = None, skip: int = 0, limit: int = 20):
        """
        Get FX revaluation history with pagination.
        company_key is accepted but ignored.
        """
        query = text("""
            SELECT
                r.id AS run_id,
                r.module,
                r.revaluation_date,
                r.total_gain,
                r.total_loss,
                r.status,
                r.created_by,
                r.created_at,
                j.id AS journal_id,
                j.voucher_number
            FROM fx_revaluation_run r
            LEFT JOIN journal_entries j 
                ON j.reference_type = 'FX_REVALUATION' 
                AND j.reference_id = r.id
            ORDER BY r.id DESC
            LIMIT :limit OFFSET :skip
        """)

        rows = self.db.execute(query, {"skip": skip, "limit": limit}).fetchall()

        # Total count
        total_query = text("SELECT COUNT(*) FROM fx_revaluation_run")
        total = self.db.execute(total_query).scalar()

        data = []
        for row in rows:
            data.append({
                "run_id": row.run_id,
                "module": row.module,
                "revaluation_date": str(row.revaluation_date),
                "total_gain": float(row.total_gain or 0),
                "total_loss": float(row.total_loss or 0),
                "net_effect": float(row.total_gain or 0) - float(row.total_loss or 0),
                "journal_number": row.voucher_number,
                "created_by": row.created_by or "",
                "created_at": str(row.created_at) if row.created_at else None,
            })

        return {
            "success": True,
            "data": data,
            "total": total,
            "skip": skip,
            "limit": limit
        }


# =========================================================
# FX HISTORY DETAIL
# =========================================================
    def get_fx_history_detail(
        self,
        run_id: int
    ):

        run = self.db.execute(text("""
            SELECT *
            FROM fx_revaluation_run
            WHERE id = :id
            LIMIT 1
        """), {
            "id": run_id
        }).fetchone()

        if not run:
            raise Exception(
                "Revaluation run not found"
            )

        lines = self.db.execute(text("""
            SELECT
                invoice_id,
                invoice_no,
                currency,
                invoice_amount,
                paid_amount,
                outstanding_amount,
                invoice_fx_rate,
                payment_fx_rate,
                revaluation_rate,
                realized_fx,
                unrealized_fx,
                total_fx,
                impact
            FROM fx_revaluation_lines
            WHERE run_id = :run_id
            ORDER BY invoice_no
        """), {
            "run_id": run_id
        }).fetchall()

        journal = self.db.execute(text("""
            SELECT *
            FROM journal_entries
            WHERE reference_type = 'FX_REVALUATION'
            AND voucher_number = :voucher_no
            LIMIT 1
        """), {
            "voucher_no":
                f"FX-AP-{str(run.revaluation_date).replace('-', '')}"
        }).fetchone()

        return {
            "success": True,

            "run": {
                "run_id":
                    run.id,

                "module":
                    run.module,

                "revaluation_date":
                    str(run.revaluation_date),

                "total_gain":
                    float(run.total_gain or 0),

                "total_loss":
                    float(run.total_loss or 0),

                "net_effect":
                    float(run.total_gain or 0)
                    -
                    float(run.total_loss or 0),

                "status":
                    run.status,

                "created_by":
                    run.created_by,

                "created_at":
                    str(run.created_at),

                "reversed_at":
                    str(run.reversed_at)
                    if run.reversed_at
                    else None
            },

            "journal": {
                "journal_id":
                    journal.id
                    if journal
                    else None,

                "voucher_number":
                    journal.voucher_number
                    if journal
                    else None
            },

            "lines": [
                {
                    "invoice_id":
                        l.invoice_id,

                    "invoice_no":
                        l.invoice_no,

                    "currency":
                        l.currency,

                    "invoice_amount":
                        float(l.invoice_amount),

                    "paid_amount":
                        float(l.paid_amount),

                    "outstanding_amount":
                        float(l.outstanding_amount),

                    "invoice_fx_rate":
                        float(l.invoice_fx_rate),

                    "payment_fx_rate":
                        float(l.payment_fx_rate)
                        if l.payment_fx_rate
                        else None,

                    "revaluation_rate":
                        float(l.revaluation_rate),

                    "realized_fx":
                        float(l.realized_fx),

                    "unrealized_fx":
                        float(l.unrealized_fx),

                    "total_fx":
                        float(l.total_fx),

                    "impact":
                        l.impact
                }
                for l in lines
            ]
        }