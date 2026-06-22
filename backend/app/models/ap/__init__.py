# backend/app/models/ap/__init__.py
"""
AP (Accounts Payable) models package.
All models in this package are automatically imported by app.db.init_db.
"""

# Import all AP models to register them with SQLAlchemy
from app.models.ap.ap_payment import APPayment
from app.models.ap.ap_ledger import APLedger, APLedgerSourceType
from app.models.ap.ap_receipt_allocation import APReceiptAllocation
from app.models.ap.ap_supplier_account import APSupplierAccount
from app.models.ap.ap_aging import APAging
from .supplier_coa_mapping import SupplierCoaMapping

__all__ = [
    "APPayment",
    "APLedger",
    "APLedgerSourceType",
    "APReceiptAllocation",
    "APSupplierAccount",
    "APAging",
    "SupplierCoaMapping",
]
