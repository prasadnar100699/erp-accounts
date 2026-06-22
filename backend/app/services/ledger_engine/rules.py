from app.models.accounting.journal_entry import JournalEntry

def apply_tax_rules(journal: JournalEntry):
    # Apply tax codes, withholdings
    pass

def apply_fx_rules(journal: JournalEntry):
    # Calculate gain/loss if multi-currency
    pass