from sqlalchemy.orm import Session

from app.services.ar_service import ARService
from app.services.ap_service import APService
from app.schemas.payments import PaymentCreate

class PaymentService:
    def __init__(self, db: Session):
        self.ar = ARService(db)
        self.ap = APService(db)

    def process_payment(self, payment: PaymentCreate):
        if payment.type == "AR":
            return self.ar.allocate_payment(payment)
        elif payment.type == "AP":
            return self.ap.allocate_payment(payment)
        # Handle bank charges, FX gain/loss