# backend/app/db/seed_accounting_events.py
"""
Accounting Events Seeder

Loads accounting events from:

app/db/config/accounting/seed_accounting_events.json

Acts as the master source of truth for accounting events.
Safe to run repeatedly.
"""

import json
import logging
from pathlib import Path

from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError

from app.models.accounting.accounting_event import AccountingEvent
from app.db.session import SessionLocal

logger = logging.getLogger(__name__)

JSON_FILE = (
    Path(__file__).parent
    / "config"
    / "accounting"
    / "seed_accounting_events.json"
)


def load_events_json() -> dict:
    if not JSON_FILE.exists():
        raise FileNotFoundError(
            f"Accounting events file not found: {JSON_FILE}"
        )

    with open(JSON_FILE, "r", encoding="utf-8") as f:
        return json.load(f)


def seed_accounting_events(db: Session):
    logger.info("=" * 80)
    logger.info("Loading Accounting Events")
    logger.info("=" * 80)

    config = load_events_json()

    events = config.get("events", [])

    if not events:
        raise ValueError(
            "No events found in seed_accounting_events.json"
        )

    existing_events = {
        e.event_code: e
        for e in db.query(AccountingEvent).all()
    }

    json_codes = set()

    added = 0
    updated = 0
    disabled = 0

    for event_data in events:

        event_code = event_data["event_code"]

        json_codes.add(event_code)

        existing = existing_events.get(event_code)

        if existing:

            changed = False

            if existing.event_name != event_data["event_name"]:
                existing.event_name = event_data["event_name"]
                changed = True

            if existing.description != event_data["description"]:
                existing.description = event_data["description"]
                changed = True

            if not existing.is_active:
                existing.is_active = True
                changed = True

            if changed:
                updated += 1
                logger.info(
                    f"~ Updated event: {event_code}"
                )

            continue

        new_event = AccountingEvent(
            event_code=event_code,
            event_name=event_data["event_name"],
            description=event_data["description"],
            is_active=True
        )

        db.add(new_event)

        added += 1

        logger.info(
            f"+ Created event: {event_code}"
        )

    #
    # Disable events not present in JSON
    #
    for event_code, event in existing_events.items():

        if event_code not in json_codes:

            if event.is_active:

                event.is_active = False

                disabled += 1

                logger.warning(
                    f"- Disabled obsolete event: {event_code}"
                )

    try:

        db.commit()

        logger.info("=" * 80)
        logger.info(
            f"Accounting Events Complete "
            f"(Added={added}, Updated={updated}, Disabled={disabled})"
        )
        logger.info("=" * 80)

    except IntegrityError as e:

        db.rollback()

        logger.error(
            f"Integrity error while seeding events: {str(e)}"
        )

        raise


def run_seed():
    db = SessionLocal()

    try:

        seed_accounting_events(db)

    except Exception as e:

        db.rollback()

        logger.exception(
            f"Accounting events seeding failed: {str(e)}"
        )

        raise

    finally:

        db.close()


if __name__ == "__main__":
    run_seed()