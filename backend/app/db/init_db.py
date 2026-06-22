# backend/app/db/init_db.py
"""
Database Initialization & Seeding Script
Runs on every application startup to:
- Ensure database exists
- Create/verify all tables from models
- Apply incremental schema fixes
- Seed idempotent master data (COA, events, mappings, payment modes, bank slips, etc.)
"""

from sqlalchemy import text, inspect, create_engine
from sqlalchemy.orm import Session
from app.db.base import Base
from app.db.session import engine, SessionLocal
from app.core.config import settings
import traceback
import logging

logger = logging.getLogger(__name__)

# ────────────────────────────────────────────────
# Import ALL models (absolute paths)
# This ensures Base.metadata knows about every table
# ────────────────────────────────────────────────
# Accounting models
from app.models.accounting.chart_of_accounts import ChartOfAccount
from app.models.accounting.journal_entry import JournalEntry
from app.models.accounting.journal_lines import JournalLine
from app.models.accounting.general_ledger import GeneralLedgerEntry
from app.models.accounting.accounting_event import AccountingEvent
from app.models.accounting.accounting_event_mapping import AccountingEventMapping
from app.models.accounting.accounting_event_mapping_line import AccountingEventMappingLine
from app.models.accounting.payment_mode import PaymentMode

# AP models
import app.models.ap
from app.models.ap.ap_aging import APAging
from app.models.ap.ap_ledger import APLedger
from app.models.ap.ap_payment import APPayment
from app.models.ap.ap_receipt_allocation import APReceiptAllocation
from app.models.ap.ap_supplier_account import APSupplierAccount
from app.models.ap.supplier_coa_mapping import SupplierCoaMapping  # ← NEW

# AR models
import app.models.ar

# Audit & others
import app.models.audit
import app.models.expenses
import app.models.integration
import app.models.masters
import app.models.bank_ledger_mapping

# ────────────────────────────────────────────────
# Seeders (all idempotent)
# ────────────────────────────────────────────────
from app.db.seed_system_coa import seed_minimal_pharma_coa
from app.db.seed_accounting_events import seed_accounting_events
from app.db.seed_accounting_event_mappings import seed_default_event_mappings
from app.db.seed_bank_slips import seed_bank_slip_templates
from app.db.seed_default_control_accounts import seed_default_control_accounts
from app.db.seed_payment_modes import seed_payment_modes_with_ledgers


def create_database_if_missing():
    """Create the database if it doesn't exist (dev convenience)"""
    try:
        db_url = str(settings.DATABASE_URL)
        if '/' not in db_url or db_url.endswith('/'):
            return  # Invalid or no DB name

        server_url, db_name = db_url.rsplit('/', 1)
        db_name = db_name.split('?', 1)[0]  # Remove query params

        tmp_engine = create_engine(server_url, pool_pre_ping=True)
        with tmp_engine.connect() as conn:
            conn.execute(text(
                f"CREATE DATABASE IF NOT EXISTS `{db_name}` "
                "DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
            ))
            conn.commit()
        logger.info(f"✓ Ensured database exists: {db_name}")
    except Exception as e:
        logger.warning(f"Database creation check skipped / failed: {e}")


def apply_schema_migrations():
    """Apply incremental fixes to existing tables (non-destructive)"""
    inspector = inspect(engine)

    # 1. purchase_bills fixes (if table exists)
    if 'purchase_bills' in inspector.get_table_names():
        logger.info("→ Applying fixes to purchase_bills...")
        # Your existing migration logic here...
        # Example: add columns, indexes, etc.
        pass

    # 2. ap_payments - ensure receipt_no
    if 'ap_payments' in inspector.get_table_names():
        cols = {c['name'] for c in inspector.get_columns('ap_payments')}
        if 'receipt_no' not in cols:
            with engine.connect() as conn:
                conn.execute(text(
                    "ALTER TABLE ap_payments "
                    "ADD COLUMN receipt_no VARCHAR(100) NULL UNIQUE"
                ))
                conn.commit()
            logger.info("✓ Added receipt_no to ap_payments")

    # 3. ap_ledger fixes (if needed)
    if 'ap_ledger' in inspector.get_table_names():
        # Add any missing columns/indexes
        pass

    # 4. bank_ledger_mapping
    if 'bank_ledger_mapping' not in inspector.get_table_names():
        logger.info("→ bank_ledger_mapping table will be created by metadata")

    # 5. ar_receipts - bank_account_id
    if 'ar_receipts' in inspector.get_table_names():
        cols = {c['name'] for c in inspector.get_columns('ar_receipts')}
        if 'bank_account_id' not in cols:
            with engine.connect() as conn:
                conn.execute(text(
                    "ALTER TABLE ar_receipts ADD COLUMN bank_account_id VARCHAR(50) NULL;"
                ))
                conn.commit()
            logger.info("✓ Added bank_account_id to ar_receipts")


def seed_accounts_payable_group(db: Session):
    """Ensure 'Accounts Payable' group exists in COA (parent for supplier ledgers)"""
    group_code = "2100"  # You can change this code if needed
    group_name = "Accounts Payable"

    exists = db.query(ChartOfAccount).filter(
        ChartOfAccount.code == group_code
    ).first()

    if not exists:
        logger.info(f"→ Seeding missing '{group_name}' group (code: {group_code})")
        group = ChartOfAccount(
            code=group_code,
            name=group_name,
            description="Control group for all supplier payable ledgers",
            account_type="LIABILITY",
            normal_balance="CREDIT",
            is_group=True,
            allow_posting=False,
            is_active=True,
            system_account=True,
            currency="USD"  # Default, can be adjusted
        )
        db.add(group)
        db.flush()
        logger.info(f"✓ '{group_name}' group seeded (id: {group.id})")


def seed_demo_supplier_mapping(db: Session):
    """Optional: Seed one demo supplier → COA mapping for testing"""
    demo_supplier_key = 999999  # Change or remove in production

    exists = db.query(SupplierCoaMapping).filter(
        SupplierCoaMapping.supplier_key == demo_supplier_key
    ).first()

    if exists:
        return

    logger.info("→ Seeding demo supplier COA mapping...")

    # Find Accounts Payable group
    ap_group = db.query(ChartOfAccount).filter(
        ChartOfAccount.name == "Accounts Payable",
        ChartOfAccount.is_group == True
    ).first()

    if not ap_group:
        logger.warning("Cannot seed demo mapping: Accounts Payable group missing")
        return

    ledger_code = f"SUP-{demo_supplier_key:06d}"
    ledger_name = "Demo Supplier Payable (Test)"

    # Check if ledger already exists
    existing_ledger = db.query(ChartOfAccount).filter(
        ChartOfAccount.code == ledger_code
    ).first()

    if existing_ledger:
        ledger = existing_ledger
    else:
        ledger = ChartOfAccount(
            code=ledger_code,
            name=ledger_name,
            description="Auto-created payable ledger for demo supplier (testing)",
            account_type="LIABILITY",
            normal_balance="CREDIT",
            allow_posting=True,
            is_group=False,
            is_active=True,
            parent_id=ap_group.id,
            currency="USD"
        )
        db.add(ledger)
        db.flush()

    # Create mapping
    mapping = SupplierCoaMapping(
        supplier_key=demo_supplier_key,
        coa_account_id=ledger.id,
        company_key="1"
    )
    db.add(mapping)
    db.commit()

    logger.info(f"✓ Demo supplier mapping seeded: {ledger_code} → supplier {demo_supplier_key}")


def init_db():
    """
    Full database initialization sequence:
    - Create database if missing
    - Create/verify all tables
    - Apply incremental migrations
    - Seed required master data (idempotent)
    """
    logger.info("=== Database Initialization Started ===")

    # 1. Ensure database exists
    create_database_if_missing()

    # 2. Create/verify ALL tables from models
    try:
        Base.metadata.create_all(bind=engine)
        logger.info("✓ All model tables created / verified (including supplier_coa_mapping)")
    except Exception as e:
        logger.error(f"⚠ Table creation/verification failed: {e}")
        traceback.print_exc()
        return

    # 3. Apply incremental schema fixes
    logger.info("\nApplying schema migrations & fixes...")
    apply_schema_migrations()

    # 4. Seed core data (in transaction blocks)
    with SessionLocal() as db:
        # 4.1 Ensure Accounts Payable group (parent for supplier ledgers)
        seed_accounts_payable_group(db)

        # 4.2 Minimal pharma COA
        logger.info("\nEnsuring minimal pharma-ready COA...")
        try:
            seed_minimal_pharma_coa(db)
            logger.info("→ Minimal COA checked / seeded")
        except Exception as e:
            logger.error(f"⚠ COA seeding failed: {e}")
            traceback.print_exc()

        # 4.3 Default control accounts
        logger.info("\nEnsuring default control accounts...")
        try:
            seed_default_control_accounts(db)
            logger.info("→ Default control accounts configured")
        except Exception as e:
            logger.error(f"⚠ Default control seeding failed: {e}")

        # 4.4 Payment modes + ledgers
        logger.info("\nEnsuring payment modes...")
        try:
            seed_payment_modes_with_ledgers(db)
            logger.info("→ Payment modes + mappings checked / seeded")
        except Exception as e:
            logger.error(f"⚠ Payment modes seeding failed: {e}")

    # 5. Accounting events (no DB session needed if stateless)
    logger.info("\nEnsuring core accounting events...")
    try:
        seed_accounting_events()
        logger.info("→ Core accounting events checked / seeded")
    except Exception as e:
        logger.error(f"⚠ Accounting events seeding failed: {e}")

    # 6. Event mappings (needs DB)
    with SessionLocal() as db:
        logger.info("\nEnsuring default event mappings...")
        try:
            seed_default_event_mappings(db)
            logger.info("→ Default event mappings checked / seeded")
        except Exception as e:
            logger.error(f"⚠ Event mappings seeding failed: {e}")

    # 7. Bank slip templates
    with SessionLocal() as db:
        logger.info("\nSeeding bank slip templates...")
        try:
            seed_bank_slip_templates(db)
            logger.info("✓ Bank slip templates seeded / verified")
        except Exception as e:
            logger.error(f"⚠ Bank slip seeding failed: {e}")

    # 8. Optional demo data (comment out in production)
    # with SessionLocal() as db:
    #     seed_demo_supplier_mapping(db)

    logger.info("\n=== Database initialization complete ===\n")


if __name__ == "__main__":
    init_db()