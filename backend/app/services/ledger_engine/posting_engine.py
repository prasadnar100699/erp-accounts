# backend/app/services/ledger_engine/posting_engine.py
from sqlalchemy.orm import Session

from app.services.ledger_engine.validators import validate_debit_credit, validate_account_type
from app.services.ledger_engine.rules import apply_tax_rules, apply_fx_rules
from app.models.accounting.journal_entry import JournalEntry, JournalLine
from app.models.accounting.general_ledger import GeneralLedger
from app.repositories.accounting_repo import AccountingRepo

class PostingEngine:
    def __init__(self, db: Session):
        self.db = db
        self.repo = AccountingRepo(db)

    def post_journal(self, journal: JournalEntry):
        validate_debit_credit(journal)
        validate_account_type(journal)
        apply_tax_rules(journal)
        apply_fx_rules(journal)
        journal.is_posted = True
        self.repo.create_journal_entry(journal)
        for line in journal.lines:
            gl = GeneralLedger(
                account_id=line.account_id,
                date=journal.date,
                debit=line.debit,
                credit=line.credit,
                description=journal.description,
                journal_entry_id=journal.id
            )
            balance = self.repo.get_ledger_balance(line.account_id) + (line.debit - line.credit)
            gl.balance = balance
            self.db.add(gl)
        self.db.commit()

    # Additional methods: post_journal_from_bill, post_journal_from_invoice, post_payment_allocation, post_fx_journal, post_expense
    def post_journal_from_bill(self, bill):
        # Create journal with AP liability debit/credit
        pass  # Implement based on rules