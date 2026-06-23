# backend/app/db/seed_system_coa.py

import json
from pathlib import Path

from sqlalchemy.orm import Session
from sqlalchemy import func

from app.models.accounting.chart_of_accounts import ChartOfAccount
from app.db.session import SessionLocal


JSON_FILE = (
    Path(__file__).parent
    / "config"
    / "coa"
    / "seed_master_coa.json"
)


def load_coa_json():
    if not JSON_FILE.exists():
        raise FileNotFoundError(
            f"COA file not found: {JSON_FILE}"
        )

    with open(JSON_FILE, "r", encoding="utf-8") as f:
        return json.load(f)


def validate_account(account: dict):
    required = [
        "code",
        "name",
        "account_type"
    ]

    for field in required:
        if field not in account:
            raise ValueError(
                f"Missing required field '{field}' "
                f"for account: {account}"
            )


def create_or_update_account(
    db: Session,
    account_data: dict
) -> ChartOfAccount:

    existing = (
        db.query(ChartOfAccount)
        .filter(
            ChartOfAccount.code == account_data["code"]
        )
        .first()
    )

    if existing:

        existing.name = account_data["name"]
        existing.description = account_data.get("description")
        existing.account_type = account_data["account_type"]
        existing.normal_balance = account_data.get(
            "normal_balance"
        )

        existing.allow_posting = account_data.get(
            "allow_posting",
            False
        )

        existing.is_group = account_data.get(
            "is_group",
            False
        )

        existing.is_locked = account_data.get(
            "is_locked",
            True
        )

        existing.system_account = account_data.get(
            "system_account",
            True
        )

        existing.is_active = account_data.get(
            "is_active",
            True
        )

        existing.currency = account_data.get(
            "currency",
            "INR"
        )

        existing.is_default_control = account_data.get(
            "is_default_control",
            False
        )

        db.flush()
        return existing

    account = ChartOfAccount(
        code=account_data["code"],
        name=account_data["name"],
        description=account_data.get("description"),
        account_type=account_data["account_type"],
        normal_balance=account_data.get("normal_balance"),
        allow_posting=account_data.get(
            "allow_posting",
            False
        ),
        is_group=account_data.get(
            "is_group",
            False
        ),
        is_locked=account_data.get(
            "is_locked",
            True
        ),
        system_account=account_data.get(
            "system_account",
            True
        ),
        is_active=account_data.get(
            "is_active",
            True
        ),
        currency=account_data.get(
            "currency",
            "INR"
        ),
        is_default_control=account_data.get(
            "is_default_control",
            False
        )
    )

    db.add(account)
    db.flush()

    return account


def seed_master_coa(db: Session):

    print("\n" + "=" * 80)
    print("Loading Master COA Template")
    print("=" * 80)

    coa_json = load_coa_json()

    accounts = coa_json.get("accounts", [])

    if not accounts:
        raise ValueError(
            "No accounts found in seed_master_coa.json"
        )

    print(
        f"Template: {coa_json.get('template_name')}"
    )
    print(
        f"Version : {coa_json.get('version')}"
    )
    print(
        f"Accounts: {len(accounts)}"
    )

    #
    # PASS 1
    # Create / Update all accounts
    #

    code_map = {}

    for acc in accounts:

        validate_account(acc)

        account = create_or_update_account(
            db,
            acc
        )

        code_map[acc["code"]] = account

    db.flush()

    #
    # PASS 2
    # Set parent hierarchy
    #

    for acc in accounts:

        parent_code = acc.get("parent_code")

        if not parent_code:
            continue

        child = code_map[acc["code"]]

        parent = code_map.get(parent_code)

        if not parent:
            raise ValueError(
                f"Parent code '{parent_code}' "
                f"not found for '{acc['code']}'"
            )

        child.parent_id = parent.id

    db.flush()

    #
    # PASS 3
    # Force control accounts
    #

    control_codes = [
        "1110",
        "1200",
        "2100"
    ]

    (
        db.query(ChartOfAccount).filter(
            ChartOfAccount.code.in_(control_codes)
        ).update(
            {
                ChartOfAccount.is_default_control: True
            },
            synchronize_session=False
        )
    )

    db.commit()

    total_accounts = (
        db.query(
            func.count(
                ChartOfAccount.id
            )
        )
        .scalar()
    )

    total_groups = (
        db.query(
            func.count(
                ChartOfAccount.id
            )
        )
        .filter(
            ChartOfAccount.is_group == True
        )
        .scalar()
    )

    total_postable = (
        db.query(
            func.count(
                ChartOfAccount.id
            )
        )
        .filter(
            ChartOfAccount.allow_posting == True
        )
        .scalar()
    )

    print("\n" + "=" * 80)
    print("Master COA Loaded Successfully")
    print("=" * 80)
    print(f"Total Accounts : {total_accounts}")
    print(f"Group Accounts : {total_groups}")
    print(f"Postable       : {total_postable}")
    print("=" * 80 + "\n")


def run_seed():
    db = SessionLocal()

    try:
        seed_master_coa(db)

    except Exception:
        db.rollback()
        raise

    finally:
        db.close()


if __name__ == "__main__":
    run_seed()