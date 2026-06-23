# backend/app/db/migrate_to_bank_mapping.py
"""
One-time migration: Copy data from old bank_ledger_mapping + bank_slip_templates
into the new combined bank_mapping table.
Run this ONCE after creating the new table but before dropping old ones.
"""

from sqlalchemy.orm import Session
import logging

from app.models.bank_mapping import BankMapping
from app.models.bank_ledger_mapping import BankLedgerMapping   # Old model
from app.models.bank_slip_template import BankSlipTemplate     # Old model

logger = logging.getLogger(__name__)


def migrate_old_data_to_bank_mapping(db: Session):
    """Migrate data from old tables to new unified bank_mapping table."""
    logger.info("[Migration] Starting data migration to bank_mapping...")

    old_ledgers = db.query(BankLedgerMapping).all()
    migrated_count = 0

    for old in old_ledgers:
        # Skip if mapping for this bank already exists
        if db.query(BankMapping).filter_by(bank_id=old.bank_id).first():
            continue

        # Find matching slip template (if any)
        slip = db.query(BankSlipTemplate).filter_by(bank_id=old.bank_id).first()

        new_entry = BankMapping(
            bank_id=old.bank_id,
            ledger_account_id=old.ledger_account_id,
            is_default=old.is_default,
            slip_module=slip.slip_module if slip else None,
            template_no=slip.template_no if slip else None,
            template_uid=slip.template_uid if slip else None,
        )
        db.add(new_entry)
        migrated_count += 1
        logger.info(f"[Migration] Migrated bank_id={old.bank_id}")

    db.commit()
    logger.info(f"[Migration] ✓ Successfully migrated {migrated_count} bank records.")