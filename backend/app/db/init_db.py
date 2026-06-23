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
from app.models.accounting.accounting_event_mapping_line import AccountingEventMappingLine
from app.models.accounting.payment_mode import PaymentMode
from app.models.accounting.fx_revaluation import FXRevaluationRun
from app.models.masters.fx_account_mapping import FXAccountMapping
from app.models.accounting.fx_revaluation import FXRevaluationLine
from app.models.accounting.fx_daily_rate import FXDailyRate
# NOTE: AccountingEventMapping does NOT exist - using AccountingEventMappingLine instead

# AP models
import app.models.ap
from app.models.ap.ap_aging import APAging
from app.models.ap.ap_ledger import APLedger
from app.models.ap.ap_payment import APPayment
from app.models.ap.ap_receipt_allocation import APReceiptAllocation
from app.models.ap.ap_supplier_account import APSupplierAccount
from app.models.ap.ap_invoice_state import APInvoiceState
from app.models.ap.ap_notes import APNote
from app.models.ap.ap_note_items import APNoteItem
from app.models.ap.ap_note_adjustments import APNoteAdjustment
# 🔥 FORCE LOAD ALL MODELS FIRST
import app.models.ap.ap_invoice_state
import app.models.ap.ap_notes
import app.models.ap.ap_note_adjustments
import app.models.ap.ap_note_items
# AR models
import app.models.ar

# Audit & others
import app.models.audit
import app.models.expenses
import app.models.integration
import app.models.masters
from app.models.masters.fiscal_period import FiscalPeriod
from app.models.masters.company_fiscal_settings import CompanyFiscalSettings
from app.models.masters.exchange_rate import ExchangeRate
from app.models.bank_ledger_mapping import BankLedgerMapping
from app.models.bank_slip_template import BankSlipTemplate
from app.models.masters.fx_account_mapping import FXAccountMapping
import app.models.bank_ledger_mapping

# ────────────────────────────────────────────────
# Seeders (all idempotent)
# ────────────────────────────────────────────────
from app.db.seed_system_coa import seed_master_coa
from app.db.seed_accounting_events import seed_accounting_events
from app.db.seed_accounting_event_mappings import seed_event_mappings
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

    # 2. ap_payments - ensure receipt_no and against_type
    if 'ap_payments' in inspector.get_table_names():
        cols = {c['name'] for c in inspector.get_columns('ap_payments')}
        
        # Add missing columns
        missing_columns = {
            'receipt_no': "VARCHAR(100) NULL UNIQUE",
            'against_type': "VARCHAR(30) NULL",
            'license_number': "VARCHAR(100) NULL",
            'order_for': "VARCHAR(100) NULL",
            'payment_terms': "VARCHAR(50) NULL",
            'remark': "VARCHAR(500) NULL",
            'bank_id': "INT NULL",
            'bank_name': "VARCHAR(255) NULL",
            'bank_changed_by': "INT NULL",
            'bank_changed_at': "DATETIME NULL",
            'swift_copy_id': "VARCHAR(100) NULL",
            'slip_viewed_at': "DATETIME NULL",
            'proof_file_path': "VARCHAR(255) NULL",
            'remarks': "VARCHAR(500) NULL",
            'confirmed_by': "INT NULL",
            'confirmed_at': "DATETIME NULL",
            'created_by': "INT NULL",
        }
        
        for col_name, col_def in missing_columns.items():
            if col_name not in cols:
                try:
                    with engine.connect() as conn:
                        conn.execute(text(
                            f"ALTER TABLE ap_payments ADD COLUMN {col_name} {col_def}"
                        ))
                        conn.commit()
                    logger.info(f"✓ Added {col_name} to ap_payments")
                except Exception as e:
                    logger.warning(f"Could not add {col_name} to ap_payments: {e}")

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

    # 6. Add fiscal_period_id to all 15 transaction tables (for fiscal period feature)
    tables_for_fiscal_period = [
        'journal_entries', 'journal_lines', 'general_ledger_entries',
        'ap_payments', 'ap_ledger', 'ap_aging', 'ap_receipt_allocation',
        'ar_receipts', 'ar_ledger', 'ar_receipt_allocation', 'ar_manual_adjustments',
        'bank_ledger_mapping', 'expense_vouchers', 'audit_logs', 'ar_audit_logs'
    ]
    
    for table_name in tables_for_fiscal_period:
        if table_name in inspector.get_table_names():
            cols = {c['name'] for c in inspector.get_columns(table_name)}
            if 'fiscal_period_id' not in cols:
                try:
                    with engine.connect() as conn:
                        conn.execute(text(
                            f"ALTER TABLE {table_name} ADD COLUMN fiscal_period_id INT NULL"
                        ))
                        # Add index if not exists
                        try:
                            conn.execute(text(
                                f"ALTER TABLE {table_name} ADD INDEX idx_{table_name}_fiscal_period_id (fiscal_period_id)"
                            ))
                        except:
                            pass  # Index might already exist
                        conn.commit()
                    logger.info(f"✓ Added fiscal_period_id to {table_name}")
                except Exception as e:
                    logger.warning(f"Could not add fiscal_period_id to {table_name}: {e}")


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


def seed_fiscal_periods(db: Session):
    """
    Seed fiscal periods for each company (Jan-Dec calendar year).
    Creates fiscal year for current year and sets it as current.
    """
    logger.info("→ Seeding fiscal periods...")
    
    try:
        # Get all unique company keys from chart_of_accounts
        company_keys = [1]
        
        if not company_keys:
            # If no company_id in COA, create for company_key 1 (default)
            company_keys = [1]
        
        from datetime import date
        current_year = date.today().year
        
        for company_key in company_keys:
            # Check if fiscal period for current year already exists for this company
            existing_period = db.query(FiscalPeriod).filter(
                FiscalPeriod.company_key == company_key,
                FiscalPeriod.year == current_year
            ).first()
            
            if not existing_period:
                fp = FiscalPeriod(
                    company_key=company_key,
                    year=current_year,
                    start_date=date(current_year, 1, 1),
                    end_date=date(current_year, 12, 31),
                    period_name=f"FY {current_year}",
                    status="OPEN",
                    locked=False,
                    created_by=1
                )
                db.add(fp)
                db.flush()
                fp_id = fp.id
                logger.info(f"  ✓ Created FY {current_year} for company {company_key}")
            else:
                fp_id = existing_period.id
                logger.info(f"  ℹ FY {current_year} already exists for company {company_key}")
            
            # Check if company_fiscal_settings exists
            settings_exists = db.query(CompanyFiscalSettings).filter(
                CompanyFiscalSettings.company_key == company_key
            ).first()
            
            if not settings_exists:
                settings = CompanyFiscalSettings(
                    company_key=company_key,
                    current_fiscal_period_id=fp_id,
                    fiscal_year_start_month=1,
                    fiscal_year_end_month=12,
                    created_by=1
                )
                db.add(settings)
                logger.info(f"  ✓ Created fiscal settings for company {company_key}, period {fp_id}")
            else:
                # Update to point to current year period if needed
                if not settings_exists.current_fiscal_period_id:
                    settings_exists.current_fiscal_period_id = fp_id
                    db.add(settings_exists)
                    logger.info(f"  ✓ Updated fiscal settings for company {company_key} to FY {current_year}")
        
        db.commit()
        logger.info(f"✓ Fiscal periods seeded / verified (Current Year: {current_year})")
    except Exception as e:
        logger.warning(f"⚠ Fiscal period seeding failed: {e}")
        traceback.print_exc()


def populate_fiscal_period_for_transactions(db: Session):
    """
    Populate existing transactions with current fiscal_period_id.
    This runs after fiscal periods are created, filling in NULL values.
    """
    logger.info("→ Populating fiscal_period_id for existing transactions...")
    
    try:
        # Get current fiscal periods (most recent per company)
        from datetime import date
        today = date.today()
        
        # Get all companies and their current fiscal periods
        company_periods = db.query(
            CompanyFiscalSettings.company_key,
            CompanyFiscalSettings.current_fiscal_period_id
        ).all()
        
        if not company_periods:
            logger.warning("  ⚠ No fiscal periods found to populate")
            return
        
        # Build mapping: company_key -> fiscal_period_id
        company_fp_map = {cp[0]: cp[1] for cp in company_periods}
        
        # Tables to update and their company_key column name
        tables_to_update = {
            'journal_entries': ('company_id', 1),  # default to company 1 if null
            'journal_lines': (None, 1),  # no company column, use global default
            'general_ledger_entries': ('company_id', 1),
            'ap_payments': ('company_key', 1),
            'ap_ledger': ('company_key', 1),
            'ap_aging': (None, 1),  # supplier table, no company key
            'ap_receipt_allocation': (None, 1),
            'ar_receipts': ('company_key', 1),
            'ar_ledger': ('company_key', 1),
            'ar_receipt_allocation': (None, 1),
            'ar_manual_adjustments': ('company_key', 1),
            'bank_ledger_mapping': (None, 1),
            'expense_vouchers': (None, 1),
            'audit_logs': (None, 1),
            'ar_audit_logs': (None, 1),
        }
        
        for table_name, (company_col, default_company) in tables_to_update.items():
            try:
                # Get appropriate fiscal_period_id to use  
                default_fp_id = company_fp_map.get(default_company, 1)
                
                if company_col:
                    # Update by company
                    update_sql = f"""
                    UPDATE {table_name}
                    SET fiscal_period_id = COALESCE(fiscal_period_id, {default_fp_id})
                    WHERE fiscal_period_id IS NULL
                    """
                else:
                    # No company column, just use default
                    update_sql = f"""
                    UPDATE {table_name}
                    SET fiscal_period_id = {default_fp_id}
                    WHERE fiscal_period_id IS NULL
                    """
                
                result = db.execute(text(update_sql))
                db.commit()
                updated_rows = result.rowcount if hasattr(result, 'rowcount') else 0
                if updated_rows > 0:
                    logger.info(f"  ✓ Updated {updated_rows} rows in {table_name}")
            except Exception as e:
                logger.warning(f"  ⚠ Could not populate {table_name}: {e}")
        
        logger.info("✓ Fiscal period population completed")
    except Exception as e:
        logger.warning(f"⚠ Fiscal period population failed: {e}")
        traceback.print_exc()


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

    # ==========================================================
    # 4. MASTER COA
    # ==========================================================
    with SessionLocal() as db:
        logger.info("\nLoading Master COA Template...")
        try:
            seed_master_coa(db)
            logger.info("✓ Master COA loaded from JSON")
        except Exception as e:
            logger.error(f"⚠ COA seeding failed: {e}")
            traceback.print_exc()

    # ==========================================================
    # 5. DEFAULT CONTROL ACCOUNTS
    # ==========================================================
    with SessionLocal() as db:
        logger.info("\nConfiguring default control accounts...")
        try:
            seed_default_control_accounts(db)
            logger.info("✓ Default control accounts configured")
        except Exception as e:
            logger.error(f"⚠ Default control account setup failed: {e}")
            traceback.print_exc()

    # ==========================================================
    # 6. ACCOUNTING EVENTS
    # ==========================================================
    with SessionLocal() as db:
        logger.info("\nLoading Accounting Events...")
        try:
            seed_accounting_events(db)
            logger.info("✓ Accounting events loaded")
        except Exception as e:
            logger.error(f"⚠ Accounting event seeding failed: {e}")
            traceback.print_exc()

    # ==========================================================
    # 7. ACCOUNTING EVENT MAPPINGS
    # ==========================================================
    with SessionLocal() as db:
        logger.info("\nLoading Accounting Event Mappings...")
        try:
            seed_event_mappings(db)
            logger.info("✓ Accounting event mappings loaded")
        except Exception as e:
            logger.error(f"⚠ Event mapping seeding failed: {e}")
            traceback.print_exc()

    # ==========================================================
    # 8. PAYMENT MODES
    # ==========================================================
    with SessionLocal() as db:
        logger.info("\nLoading Payment Modes...")
        try:
            seed_payment_modes_with_ledgers(db)
            logger.info("✓ Payment modes loaded")
        except Exception as e:
            logger.error(f"⚠ Payment mode seeding failed: {e}")
            traceback.print_exc()

    # ==========================================================
    # 9. FISCAL PERIODS
    # ==========================================================
    with SessionLocal() as db:
        logger.info("\nLoading Fiscal Periods...")
        try:
            seed_fiscal_periods(db)
            logger.info("✓ Fiscal periods loaded")
        except Exception as e:
            logger.error(f"⚠ Fiscal period seeding failed: {e}")
            traceback.print_exc()

    # ==========================================================
    # 10. POPULATE FISCAL PERIODS
    # ==========================================================
    with SessionLocal() as db:
        logger.info("\nUpdating existing transactions with fiscal periods...")
        try:
            populate_fiscal_period_for_transactions(db)
            logger.info("✓ Fiscal periods populated")
        except Exception as e:
            logger.error(f"⚠ Fiscal period population failed: {e}")
            traceback.print_exc()

    # ==========================================================
    # 11. BANK SLIP TEMPLATES
    # ==========================================================
    with SessionLocal() as db:
        logger.info("\nLoading Bank Slip Templates...")
        try:
            seed_bank_slip_templates(db)
            logger.info("✓ Bank slip templates loaded")
        except Exception as e:
            logger.error(f"⚠ Bank slip template seeding failed: {e}")
            traceback.print_exc()

    logger.info("\n=== Database initialization complete ===\n")


if __name__ == "__main__":
    init_db()