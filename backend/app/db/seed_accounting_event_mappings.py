"""
Accounting Event Mapping Seeder

Loads mappings from:

app/db/config/accounting/seed_accounting_event_mappings.json

Resolves account_code -> account_id dynamically.

Safe for:
- Fresh installs
- Upgrades
- COA reseeding
- New client databases
"""

import json
import logging
from pathlib import Path

from sqlalchemy.orm import Session

from app.db.session import SessionLocal
from app.models.accounting.accounting_event import AccountingEvent
from app.models.accounting.accounting_event_mapping_line import (
    AccountingEventMappingLine
)
from app.models.accounting.chart_of_accounts import ChartOfAccount

logger = logging.getLogger(__name__)

JSON_FILE = (
    Path(__file__).parent
    / "config"
    / "accounting"
    / "seed_accounting_event_mappings.json"
)


def load_mapping_json():

    if not JSON_FILE.exists():
        raise FileNotFoundError(
            f"Mapping file not found: {JSON_FILE}"
        )

    with open(JSON_FILE, "r", encoding="utf-8") as f:
        return json.load(f)


def get_account_id(db: Session, account_code: str | None):

    if not account_code:
        return None

    account = (
        db.query(ChartOfAccount)
        .filter(
            ChartOfAccount.code == account_code
        )
        .first()
    )

    if not account:
        raise ValueError(
            f"COA account not found: {account_code}"
        )

    return account.id


def seed_event_mappings(db: Session):

    logger.info("=" * 80)
    logger.info("Loading Accounting Event Mappings")
    logger.info("=" * 80)

    config = load_mapping_json()

    mappings = config.get("mappings", [])

    if not mappings:
        raise ValueError(
            "No mappings found in seed_accounting_event_mappings.json"
        )

    #
    # Build event map
    #
    event_map = {
        e.event_code: e
        for e in db.query(AccountingEvent).all()
    }

    #
    # Development mode:
    # Reset all mappings
    #
    deleted = (
        db.query(AccountingEventMappingLine)
        .delete(synchronize_session=False)
    )

    logger.info(
        f"Deleted {deleted} existing mapping lines"
    )

    db.flush()

    added = 0

    for mapping in mappings:

        event_code = mapping["event_code"]

        event = event_map.get(event_code)

        if not event:

            logger.warning(
                f"Event not found: {event_code}"
            )

            continue

        for line in mapping["lines"]:

            account_id = None

            if not line.get("is_dynamic", False):

                account_id = get_account_id(
                    db,
                    line.get("account_code")
                )

            new_line = AccountingEventMappingLine(
                event_id=event.id,
                account_id=account_id,
                entry_type=line["entry_type"],
                sequence=line["sequence"],
                source_field=line.get(
                    "source_field"
                ),
                is_dynamic=line.get(
                    "is_dynamic",
                    False
                ),
                dynamic_source=line.get(
                    "dynamic_source"
                ),
                description=line.get(
                    "description"
                ),
                fixed_amount=line.get(
                    "fixed_amount"
                ),
                amount_modifier=line.get(
                    "amount_modifier"
                ),
                is_active=True
            )

            db.add(new_line)

            added += 1

            logger.info(
                f"Added: {event_code} "
                f"seq={line['sequence']} "
                f"{line['entry_type']}"
            )

    db.commit()

    logger.info("=" * 80)
    logger.info(
        f"Accounting Event Mappings Loaded "
        f"({added} lines)"
    )
    logger.info("=" * 80)


def run_seed():

    db = SessionLocal()

    try:

        seed_event_mappings(db)

    except Exception as e:

        db.rollback()

        logger.exception(
            f"Mapping seed failed: {str(e)}"
        )

        raise

    finally:

        db.close()


if __name__ == "__main__":
    run_seed()