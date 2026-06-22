from app.models.accounting.journal_entry import JournalEntry
from app.core.exceptions import DomainException

def validate_debit_credit(journal: JournalEntry):
    total_debit = sum(line.debit for line in journal.lines)
    total_credit = sum(line.credit for line in journal.lines)
    if total_debit != total_credit:
        raise DomainException("Debits must equal credits")

def validate_account_type(journal: JournalEntry):
    # Ensure correct account types per transaction
    pass