# backend/app/db/seed_payment_modes.py
from sqlalchemy.orm import Session
from app.models.accounting.payment_mode import PaymentMode
from app.models.accounting.chart_of_accounts import ChartOfAccount
from app.db.session import SessionLocal


def seed_payment_modes_with_ledgers(db: Session):
    """
    Seed standard payment modes + auto-map to correct ledger accounts.
    Idempotent — safe to run multiple times.
    """
    print("→ Seeding payment modes with ledger mappings...")

    # Get required ledger accounts (from COA)
    cash_acc = db.query(ChartOfAccount).filter_by(code="1110").first()
    bank_acc = db.query(ChartOfAccount).filter_by(code="1120").first()

    if not cash_acc or not bank_acc:
        print("⚠ Cash (1110) or Bank (1120) account missing — skipping mapping")
        return

    modes = [
        {"name": "Cash", "desc": "Cash payments / deposits", "ledger_id": cash_acc.id},
        {"name": "UPI", "desc": "UPI payments (Google Pay, PhonePe, etc.)", "ledger_id": bank_acc.id},
        {"name": "Cheque", "desc": "Payment by cheque / demand draft", "ledger_id": bank_acc.id},
        {"name": "Bank Transfer", "desc": "NEFT / RTGS / IMPS / Wire", "ledger_id": bank_acc.id},
        {"name": "Demand Draft", "desc": "Payment by DD", "ledger_id": bank_acc.id},
    ]

    added = 0
    for m in modes:
        existing = db.query(PaymentMode).filter_by(name=m["name"]).first()
        if not existing:
            mode = PaymentMode(
                name=m["name"],
                description=m["desc"],
                ledger_account_id=m["ledger_id"],
                is_active=True
            )
            db.add(mode)
            added += 1
            print(f"→ Added {m['name']} → mapped to {m['ledger_id']}")

        elif not existing.ledger_account_id:
            existing.ledger_account_id = m["ledger_id"]
            print(f"→ Updated {m['name']} → mapped to {m['ledger_id']}")

    if added > 0:
        db.commit()
        print(f"→ Added {added} new payment modes with ledger mappings")
    else:
        print("→ All payment modes already exist")


def run_seed():
    db = SessionLocal()
    try:
        seed_payment_modes_with_ledgers(db)
    finally:
        db.close()


if __name__ == "__main__":
    run_seed()