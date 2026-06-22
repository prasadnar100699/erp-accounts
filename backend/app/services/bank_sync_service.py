# app/services/bank_sync_service.py (suggested)

from app.models.accounting.chart_of_accounts import ChartOfAccount
from app.models.integration.company_bank_details import CompanyBankDetail  # adjust import
from sqlalchemy.orm import Session

def sync_company_bank_accounts(db: Session, company_key: str):
    bank_group = db.query(ChartOfAccount)\
        .filter_by(code="1110", is_group=True)\
        .first()

    if not bank_group:
        raise ValueError("Bank Accounts group (1110) not found — run core COA seed first")

    existing_codes = {
        acc.code for acc in db.query(ChartOfAccount)
        .filter(ChartOfAccount.parent_id == bank_group.id)
        .all()
    }

    banks = db.query(CompanyBankDetail)\
        .filter_by(company_key=company_key)\
        .all()

    created = 0
    for bank in banks:
        last4 = bank.account_no[-4:] if bank.account_no else "XXXX"
        name = f"{bank.bank_name} - {last4}"
        code_candidate = f"1110-{len(existing_codes) + created + 1:02d}"  # simple increment

        if any(name in acc.name for acc in existing_codes):  # very basic duplicate check
            continue

        acc = ChartOfAccount(
            code         = code_candidate,  # ← you can improve code generation
            name         = name,
            account_type = "Asset",
            is_group     = False,
            currency     = bank.currency_key,
            parent_id    = bank_group.id,
            is_active    = True,
            is_locked    = False,           # user can deactivate if needed
            created_by   = 0,               # system
        )
        db.add(acc)
        created += 1

    if created > 0:
        db.commit()
        print(f"→ Created {created} new bank ledger accounts")