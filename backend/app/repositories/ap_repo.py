# /backend/app/repositories/ap_repo.py
from sqlalchemy.orm import Session

## PurchaseBill import removed as per request.
from app.models.ap.supplier_payment import SupplierPayment
from app.models.ap.ap_aging import APAging

class APRepo:
    def __init__(self, db: Session):
        self.db = db

    # PurchaseBill related methods removed as per request.

    # Aging snapshot queries