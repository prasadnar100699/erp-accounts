# backend/app/db/seed_accounting_events.py
from sqlalchemy.orm import Session
from app.models.accounting.accounting_event import AccountingEvent
from app.db.session import SessionLocal  # or use get_db() dependency


CORE_EVENTS = [
    {
        "event_code": "SALES_INVOICE",
        "event_name": "Sales Invoice",
        "description": "Triggered when a sales invoice is created",
    },
    {
        "event_code": "PURCHASE_INVOICE",
        "event_name": "Purchase Invoice",
        "description": "Triggered when a purchase bill is recorded",
    },
    {
        "event_code": "CUSTOMER_PAYMENT",
        "event_name": "Customer Payment",
        "description": "Triggered when a customer payment is received",
    },
    {
        "event_code": "SUPPLIER_PAYMENT",
        "event_name": "Supplier Payment",
        "description": "Triggered when a supplier payment is made",
    },
    {
        "event_code": "EXPENSE",
        "event_name": "Expense Entry",
        "description": "Triggered when an expense is recorded",
    },
    {
        "event_code": "CREDIT_NOTE",
        "event_name": "Sales Credit Note",
        "description": "Triggered when a sales return or adjustment is recorded",
    },
    {
        "event_code": "DEBIT_NOTE",
        "event_name": "Purchase Debit Note",
        "description": "Triggered when a purchase adjustment occurs",
    },
    {
        "event_code": "FX_REVALUATION",
        "event_name": "Foreign Currency Revaluation",
        "description": "Triggered during foreign currency revaluation",
    },
]


def seed_accounting_events(db: Session = None):
    """
    Idempotent seeding of core system accounting events.
    Safe to call multiple times — only inserts missing events.
    """
    close_session = False
    if db is None:
        db = SessionLocal()
        close_session = True

    try:
        print("→ Seeding core accounting events...")

        added_count = 0
        existing_codes = {
            e.event_code for e in db.query(AccountingEvent.event_code).all()
        }

        for event_data in CORE_EVENTS:
            code = event_data["event_code"]

            if code in existing_codes:
                # print(f"→ {code} already exists — skipping")
                continue

            event = AccountingEvent(
                event_code=code,
                event_name=event_data["event_name"],
                description=event_data["description"],
                is_active=True,
                # created_by = 0  # optional - system user
            )
            db.add(event)
            added_count += 1
            print(f"→ Added {code}")

        if added_count > 0:
            db.commit()
            print(f"→ Successfully added {added_count} new accounting events")
        else:
            print("→ All core accounting events already exist — no changes")

    except Exception as e:
        if db is not None:
            db.rollback()
        print(f"⚠ Accounting events seeding failed: {str(e)}")
        raise

    finally:
        if close_session and db is not None:
            db.close()

    return added_count


def run_seed_accounting_events():
    """CLI / manual execution helper"""
    seed_accounting_events()


if __name__ == "__main__":
    run_seed_accounting_events()