from app.repositories.accounting_repo import get_general_ledger
from app.models.accounting.chart_of_accounts import ChartOfAccount
from sqlalchemy.orm import Session


class LedgerService:
    """Service for general ledger operations."""
    
    def __init__(self, db: Session):
        self.db = db
    

    def post_to_gl(self, invoice):
        """Post invoice to general ledger."""
        # TODO: Implement GL posting logic for the invoice
        pass

    def post_receipt_to_gl(self, receipt):
        """
        Post a confirmed AR receipt to the General Ledger.
        Returns the created GL journal entry ID.
        """
        # TODO: Implement actual GL posting logic here
        # For now, just simulate and return a dummy ID
        gl_entry_id = 1  # Replace with actual logic
        return gl_entry_id


def fetch_general_ledger(
    db: Session,
    account_id: int,
    start_date=None,
    end_date=None,
    fiscal_year_start=None,
):
    entries_list, summary = get_general_ledger(
        db, account_id, start_date, end_date, fiscal_year_start
    )

    # Debug logging
    print(f"fetch_general_ledger: account_id={account_id} → {len(entries_list)} entries")
    if entries_list:
        print("Sample entry:", entries_list[0])

    account = db.get(ChartOfAccount, account_id)
    if not account:
        raise ValueError(f"Account not found: ID {account_id}")

    print(f"Account fetched: {account.code} - {account.name} | type: {account.account_type}")

    ledger_entries = []
    for e in entries_list:
        ref_type = e.get("reference_type", "")
        ref_number = e.get("reference_number", "")
        source_link = f"/{ref_type.lower().replace(' ', '-')}/{ref_number}" if ref_type and ref_number else ""

        ledger_entries.append({
            "id": e.get("id"),
            "posting_date": e.get("posting_date"),
            "reference_type": ref_type,
            "reference_number": ref_number,
            "description": e.get("description", ""),
            "debit": e.get("debit", 0.0),
            "credit": e.get("credit", 0.0),
            "balance": e.get("balance", 0.0),
            "posted_by_username": "admin",  # ← TODO: replace with real lookup
            "source_link": source_link,
        })

    return {
        "account_code": account.code,
        "account_name": account.name,
        "currency": account.currency or "INR",  # more realistic default for India
        "account_type": account.account_type,   # ← FIXED: no .value !
        "entries": ledger_entries,
        "summary": summary,
    }