# backend/app/services/ap_state_service.py

from sqlalchemy.orm import Session
from sqlalchemy import create_engine, text
from datetime import date

from app.models.ap.ap_invoice_state import APInvoiceState
from app.core.config import settings
from app.services.fx_service import FXService


class APInvoiceStateService:

    def __init__(self, db: Session):
        self.db = db  # ✅ Accounts DB

        # ✅ Inventory DB
        self.inventory_engine = create_engine(
            f"mysql+pymysql://{settings.PURCHASE_DB_USER}:{settings.PURCHASE_DB_PASSWORD}"
            f"@{settings.PURCHASE_DB_HOST}:{settings.PURCHASE_DB_PORT}/{settings.INVENTORY_DB_NAME}"
        )

        # ✅ User DB (for currency + company)
        self.user_engine = create_engine(
            f"mysql+pymysql://{settings.USER_DB_USER}:{settings.USER_DB_PASSWORD}"
            f"@{settings.USER_DB_HOST}:{settings.USER_DB_PORT}/{settings.USER_DB_NAME}"
        )

    # ───────────────────────────────────────────────
    # MAIN SYNC FUNCTION
    # ───────────────────────────────────────────────
    def generate_from_payment_waiting(self, company_key: int):

        print("🚀 AP Sync Started")

        # -----------------------------
        # STEP 1: Fetch Inventory Data
        # -----------------------------
        inventory_query = text("""
            SELECT
                payment_waiting_id,
                supplier_key,
                invoice_number,
                invoice_date,
                currency_key,
                total_amount,
                COALESCE(total_amount,0)
                    - COALESCE(partial_paid_amount,0)
                    - COALESCE(credit_amount,0) AS outstanding
            FROM payment_waiting_list
            WHERE deleted = b'0'
        """)

        with self.inventory_engine.connect() as conn:
            inventory_rows = conn.execute(inventory_query).fetchall()

        print(f"📦 Inventory rows fetched: {len(inventory_rows)}")

        if not inventory_rows:
            return {
                "created": 0,
                "updated": 0,
                "total_processed": 0
            }

        # -----------------------------
        # STEP 2: Currency Mapping
        # -----------------------------
        currency_map = {}

        try:
            currency_query = text("""
                SELECT currency_key, currency_code
                FROM currency_master
                WHERE delete_flag = 0
            """)

            with self.user_engine.connect() as conn:
                rows = conn.execute(currency_query).fetchall()

            currency_map = {r[0]: r[1] for r in rows}

            print(f"💱 Currency loaded: {len(currency_map)}")

        except Exception as e:
            print(f"⚠️ Currency fetch failed: {str(e)}")

        # -----------------------------
        # STEP 3: Base Currency (ONCE)
        # -----------------------------
        base_currency = FXService.get_base_currency(
            self.db,
            company_key
        )

        print(f"🏦 Base Currency: {base_currency}")

        # -----------------------------
        # STEP 4: Process Data
        # -----------------------------
        created = 0
        updated = 0
        processed = 0

        for row in inventory_rows:

            # ❗ Supplier required
            if not row.supplier_key:
                print(f"⚠️ Skipping {row.payment_waiting_id} (no supplier)")
                continue

            outstanding = float(row.outstanding or 0)

            if outstanding <= 0:
                continue

            processed += 1

            # ✅ Currency
            currency_code = currency_map.get(
                row.currency_key,
                base_currency
            )

            # ✅ Invoice Date
            invoice_date = row.invoice_date or date.today()

            # -----------------------------
            # STEP 5: FX Rate
            # -----------------------------
            exchange_rate = FXService.get_rate(
                db=self.db,
                currency_code=currency_code,
                rate_date=invoice_date,
                company_key=company_key
            )

            # 🔒 SAFETY CHECK
            if exchange_rate == 1.0 and currency_code != base_currency:
                raise Exception(
                    f"❌ Missing FX rate for {currency_code} on {invoice_date}"
                )

            base_outstanding = outstanding * exchange_rate

            # -----------------------------
            # STEP 6: UPSERT
            # -----------------------------
            existing = self.db.query(APInvoiceState).filter(
                APInvoiceState.source_invoice_id == row.payment_waiting_id
            ).first()

            if existing:
                existing.supplier_key = row.supplier_key
                existing.invoice_number = row.invoice_number
                existing.invoice_date = invoice_date
                existing.currency_code = currency_code
                existing.total_amount = float(row.total_amount or 0)
                existing.outstanding_amount = outstanding
                existing.exchange_rate = exchange_rate
                existing.base_outstanding = base_outstanding
                updated += 1
            else:
                obj = APInvoiceState(
                    source_invoice_id=row.payment_waiting_id,
                    supplier_key=row.supplier_key,
                    invoice_number=row.invoice_number,
                    invoice_date=invoice_date,
                    currency_code=currency_code,
                    total_amount=float(row.total_amount or 0),
                    outstanding_amount=outstanding,
                    exchange_rate=exchange_rate,
                    base_outstanding=base_outstanding
                )
                self.db.add(obj)
                created += 1

        # -----------------------------
        # STEP 7: COMMIT
        # -----------------------------
        self.db.commit()

        print("✅ AP Sync Completed")

        return {
            "created": created,
            "updated": updated,
            "total_processed": processed
        }