# backend/app/db/seed_default_control_accounts.py
from sqlalchemy.orm import Session
from app.models.accounting.chart_of_accounts import ChartOfAccount
from app.db.session import SessionLocal

def seed_default_control_accounts(db: Session):
    """
    Pure DB-driven default control accounts.
    No hardcoding in business logic.
    Admin isko baad mein bhi change kar sakta hai.
    """
    print("→ Seeding / updating default control accounts...")

    defaults = {
        "DEFAULT_AR":  "1200",   # Accounts Receivable Control
        "DEFAULT_AP":  "2100",   # Accounts Payable Control  
        "DEFAULT_CASH": "1110",  # Cash in Hand (for payment modes)
    }

    for key, code in defaults.items():
        acc = db.query(ChartOfAccount).filter_by(code=code).first()
        if acc:
            acc.is_default_control = True
            print(f"✓ Marked {code} as default control for {key}")
        else:
            print(f"⚠ Account {code} not found for {key}")

    db.commit()
    print("→ Default control accounts configured successfully")


def run_seed():
    db = SessionLocal()
    try:
        seed_default_control_accounts(db)
    finally:
        db.close()


if __name__ == "__main__":
    run_seed()