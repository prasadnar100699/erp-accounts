# backend/app/services/accounting/__init__.py
"""
Accounting services package.

Core services for automatic journal entry creation and posting:
- PostingService: Handles posting journals to the general ledger
- JournalService: Handles automatic journal creation from business events
"""

from app.services.accounting.posting_service import PostingService
from app.services.accounting.journal_service import JournalService

__all__ = ["PostingService", "JournalService"]
