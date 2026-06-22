# backend/app/db/seed_system_coa.py
from sqlalchemy import text, func
from sqlalchemy.orm import Session
from app.models.accounting.chart_of_accounts import ChartOfAccount
from app.db.session import SessionLocal


def create_or_get(
    db: Session,
    code: str,
    name: str,
    acc_type: str,
    normal_balance: str | None = None,
    allow_posting: bool = False,
    is_group: bool = False,
    is_locked: bool = True,
    system_account: bool = True,
    currency: str | None = "INR",
    parent_id: int | None = None,
    is_default_control: bool = False,
) -> ChartOfAccount:
    """
    Idempotent: Get existing account by code or create new one.
    Updates allow_posting/is_default_control if changed.
    """
    existing = db.query(ChartOfAccount).filter_by(code=code).first()
    if existing:
        # Safety: enforce correct postable flag
        if existing.allow_posting != allow_posting:
            existing.allow_posting = allow_posting
            db.flush()
        if existing.is_default_control != is_default_control:
            existing.is_default_control = is_default_control
            db.flush()
        return existing

    account = ChartOfAccount(
        code=code,
        name=name,
        account_type=acc_type,
        normal_balance=normal_balance,
        allow_posting=allow_posting,
        is_group=is_group,
        is_locked=is_locked,
        system_account=system_account,
        is_active=True,
        currency=currency,
        parent_id=parent_id,
        is_default_control=is_default_control,
    )
    db.add(account)
    db.flush()
    return account


def seed_minimal_pharma_coa(db: Session):
    """
    Seeds essential pharma-ready Chart of Accounts structure.
    - Groups are non-postable
    - Posting accounts (leaf/control) are postable
    - Default control accounts marked properly
    - Idempotent — safe to run multiple times
    """
    print("→ Checking / seeding pharma-ready minimal COA...")

    # Check if core structure already exists (look for 5 root + key posting accounts)
    root_count = db.query(func.count(ChartOfAccount.id)).filter(
        ChartOfAccount.parent_id.is_(None)
    ).scalar()

    key_posting_codes = ['1110', '1200', '2100', '4100', '5100']
    posting_exists = db.query(func.count(ChartOfAccount.id)).filter(
        ChartOfAccount.code.in_(key_posting_codes)
    ).scalar()

    if root_count >= 5 and posting_exists == len(key_posting_codes):
        # Extra safety: check if 1200 is postable
        ar_postable = db.query(ChartOfAccount.allow_posting).filter_by(code="1200").scalar()
        if ar_postable:
            print("→ Minimal pharma COA already seeded and correctly configured. Skipping.")
            return

    print("→ (Re)Seeding / fixing pharma-ready minimal COA...")

    # ── 1. ASSETS ───────────────────────────────────────────────────────────────
    assets = create_or_get(
        db, "1000", "Assets", "ASSET", "DEBIT",
        allow_posting=False, is_group=True, is_locked=True
    )

    cash_bank = create_or_get(
        db, "1100", "Cash & Bank", "ASSET", "DEBIT",
        allow_posting=False, is_group=True, parent_id=assets.id
    )
    create_or_get(
        db, "1110", "Cash in Hand", "ASSET", "DEBIT",
        allow_posting=True, parent_id=cash_bank.id, is_default_control=True
    )
    create_or_get(
        db, "1120", "Bank Accounts", "ASSET", "DEBIT",
        allow_posting=False, is_group=True, parent_id=cash_bank.id
    )

    # AR control account — group + postable (common in many ERPs)
    create_or_get(
        db, "1200", "Accounts Receivable (Debtors)", "ASSET", "DEBIT",
        allow_posting=True, is_group=True, parent_id=assets.id, is_default_control=True
    )

    create_or_get(
        db, "1300", "Inventory - Medicines", "ASSET", "DEBIT",
        allow_posting=True, parent_id=assets.id
    )

    # ── 2. LIABILITIES ──────────────────────────────────────────────────────────
    liabilities = create_or_get(
        db, "2000", "Liabilities", "LIABILITY", "CREDIT",
        allow_posting=False, is_group=True, is_locked=True
    )
    create_or_get(
        db, "2100", "Accounts Payable (Creditors)", "LIABILITY", "CREDIT",
        allow_posting=True, is_group=True, parent_id=liabilities.id, is_default_control=True
    )
    create_or_get(
        db, "2200", "Taxes Payable (VAT/GST/Withholding)", "LIABILITY", "CREDIT",
        allow_posting=True, parent_id=liabilities.id
    )

    # ── 3. EQUITY ───────────────────────────────────────────────────────────────
    equity = create_or_get(
        db, "3000", "Equity", "EQUITY", "CREDIT",
        allow_posting=False, is_group=True, is_locked=True
    )
    create_or_get(
        db, "3100", "Retained Earnings", "EQUITY", "CREDIT",
        allow_posting=True, parent_id=equity.id
    )

    # ── 4. INCOME ───────────────────────────────────────────────────────────────
    income = create_or_get(
        db, "4000", "Income", "INCOME", "CREDIT",
        allow_posting=False, is_group=True, is_locked=True
    )
    create_or_get(
        db, "4100", "Sales - Medicines", "INCOME", "CREDIT",
        allow_posting=True, parent_id=income.id
    )

    # ── 5. EXPENSES ─────────────────────────────────────────────────────────────
    expenses = create_or_get(
        db, "5000", "Expenses", "EXPENSE", "DEBIT",
        allow_posting=False, is_group=True, is_locked=True
    )
    create_or_get(
        db, "5100", "Purchase Cost - Medicines", "EXPENSE", "DEBIT",
        allow_posting=True, parent_id=expenses.id
    )
    create_or_get(
        db, "5200", "Freight & Clearing Charges", "EXPENSE", "DEBIT",
        allow_posting=True, parent_id=expenses.id
    )

    # ── Force-fix: Ensure key posting accounts are postable ─────────────────────
    postable_codes = ['1110', '1200', '2100', '4100', '5100', '2200', '1300', '3100']
    db.execute(
        text("""
            UPDATE chart_of_accounts 
            SET allow_posting = 1 
            WHERE code IN :codes
        """),
        {"codes": tuple(postable_codes)}
    )

    # ── Set default control flags (used by event posting) ──────────────────────
    db.execute(
        text("""
            UPDATE chart_of_accounts 
            SET is_default_control = 1 
            WHERE code IN ('1200', '2100', '1110')
        """)
    )

    db.commit()

    # ── Final stats ─────────────────────────────────────────────────────────────
    total_accounts = db.query(func.count(ChartOfAccount.id)).scalar()
    postable_count = db.query(func.count(ChartOfAccount.id)).filter(
        ChartOfAccount.allow_posting == True
    ).scalar()

    print(f"→ Pharma COA seeded/verified: {total_accounts} total accounts")
    print(f"  → {postable_count} postable accounts ready for GL posting")


def run_seed():
    db = SessionLocal()
    try:
        seed_minimal_pharma_coa(db)
    finally:
        db.close()


if __name__ == "__main__":
    run_seed()