# backend/app/services/ledger_service.py

from typing import Optional
from datetime import date

from sqlalchemy.orm import Session, joinedload

from app.repositories.accounting_repo import get_general_ledger
from app.models.accounting.chart_of_accounts import ChartOfAccount
from app.models.accounting.journal_entry import JournalEntry
from app.models.accounting.journal_lines import JournalLine


def fetch_general_ledger(
    db: Session,
    account_id: int,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    fiscal_year_start: Optional[date] = None,
    limit: int = 100,
    offset: int = 0,

    voucher_types=None,

    reference_number: Optional[str] = None,
    narration: Optional[str] = None,
    particulars: Optional[str] = None,

    min_amount: Optional[float] = None,
    max_amount: Optional[float] = None,

    fiscal_period_id: Optional[int] = None,
):
    """
    General Ledger Service
    """

    entries_list, summary, total_count, opening_balance, closing_balance = (
        get_general_ledger(
            db=db,
            account_id=account_id,
            start_date=start_date,
            end_date=end_date,
            fiscal_year_start=fiscal_year_start,

            limit=limit,
            offset=offset,

            voucher_types=voucher_types,

            min_amount=min_amount,
            max_amount=max_amount,

            fiscal_period_id=fiscal_period_id,
        )
    )

    account = db.get(ChartOfAccount, account_id)

    if not account:
        raise ValueError(f"Account not found: ID {account_id}")

    # ------------------------------------------------------------
    # Load Journals
    # ------------------------------------------------------------

    journal_ids = {
        e.get("journal_entry_id")
        for e in entries_list
        if e.get("journal_entry_id")
    }

    journals = {}

    if journal_ids:
        journal_objs = (
            db.query(JournalEntry)
            .options(
                joinedload(JournalEntry.lines)
                .joinedload(JournalLine.account)
            )
            .filter(JournalEntry.id.in_(journal_ids))
            .all()
        )

        journals = {
            j.id: j
            for j in journal_objs
        }

    # ------------------------------------------------------------
    # Sort Entries
    # ------------------------------------------------------------

    entries_sorted = sorted(
        entries_list,
        key=lambda e: (
            e.get("posting_date") or "",
            e.get("id") or 0,
        ),
    )

    running_balance = float(opening_balance)

    ledger_entries = []

    for e in entries_sorted:

        try:

            ref_type = e.get("reference_type", "")
            ref_number = e.get("reference_number", "")

            journal_entry_id = e.get("journal_entry_id")

            journal = (
                journals.get(journal_entry_id)
                if journal_entry_id
                else None
            )

            # --------------------------------------------------------
            # Particulars
            # --------------------------------------------------------

            counter_accounts = []

            if journal and journal.lines:

                for line in journal.lines:

                    if (
                        not line
                        or line.account_id == account_id
                        or not line.account
                    ):
                        continue

                    acc_name = line.account.name.strip()

                    if acc_name.lower() in [
                        "stock-in-hand",
                        "stock in hand",
                        "inventory",
                    ]:

                        if journal.reference_type == "SALES_INVOICE":
                            counter_accounts.append("Sales")

                        elif journal.reference_type in [
                            "PURCHASE_INVOICE",
                            "SUPPLIER_INVOICE",
                        ]:
                            counter_accounts.append(
                                "Medicine Purchase"
                            )

                    else:
                        counter_accounts.append(acc_name)

            if counter_accounts:

                particulars_value = ", ".join(
                    list(dict.fromkeys(counter_accounts))
                )

            else:

                particulars_value = (
                    getattr(journal, "description", None)
                    or e.get("description")
                    or e.get("line_description")
                    or "Opening Balance"
                )

            # --------------------------------------------------------
            # Voucher Type
            # --------------------------------------------------------

            if journal and journal.voucher_type:

                voucher_type_val = journal.voucher_type

            else:

                voucher_type_val = (
                    e.get("voucher_type")
                    or e.get("reference_type")
                    or "JOURNAL"
                )

            # --------------------------------------------------------
            # Voucher Number
            # --------------------------------------------------------

            if journal and journal.voucher_number:

                voucher_no = journal.voucher_number

            elif journal and journal.reference_number:

                voucher_no = journal.reference_number

            elif journal:

                voucher_no = f"JRN-{journal.id}"

            else:

                voucher_no = (
                    e.get("voucher_number")
                    or e.get("reference_number")
                    or "-"
                )

            # --------------------------------------------------------
            # Narration
            # --------------------------------------------------------

            narration_value = (
                getattr(journal, "description", None)
                or e.get("description")
                or ""
            )

            # --------------------------------------------------------
            # Source Link
            # --------------------------------------------------------

            source_link = (
                f"/{ref_type.lower().replace(' ', '-')}/{ref_number}"
                if ref_type and ref_number
                else ""
            )

            # --------------------------------------------------------
            # Running Balance
            # --------------------------------------------------------

            debit = float(e.get("debit") or 0)

            credit = float(e.get("credit") or 0)

            running_balance += (
                debit - credit
            )

            ledger_entries.append(
                {
                    "id": e.get("id"),
                    "posting_date": e.get("posting_date"),

                    "voucher_type": voucher_type_val,
                    "voucher_no": voucher_no,

                    "particulars": particulars_value,
                    "narration": narration_value,

                    "debit": debit,
                    "credit": credit,

                    "balance": running_balance,

                    "posted_by_username": "admin",

                    "source_link": source_link,

                    "journal_id": journal_entry_id,

                    "voucher_number": voucher_no,

                    "reference_type": ref_type,
                }
            )

        except Exception as err:

            print(
                f"[GL] Error processing entry idx={e.get('id')} "
                f"entry={e} error={err}"
            )

            import traceback
            traceback.print_exc()

            continue

    return {
        "account_id": account.id,
        "account_code": account.code,
        "account_name": account.name,
        "currency": account.currency or "INR",
        "account_type": account.account_type,
        "normal_balance": account.normal_balance,

        "opening_balance": opening_balance,
        "closing_balance": closing_balance,

        "total_count": total_count,

        "entries": ledger_entries,

        "summary": summary,
    }