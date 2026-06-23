# backend/app/repositories/ap_invoice_state_repo.py
from sqlalchemy.orm import Session
from app.models.ap.ap_invoice_state import APInvoiceState


class APInvoiceStateRepo:

    @staticmethod
    def get_open_foreign_invoices(db: Session):
        return db.query(APInvoiceState).filter(
            APInvoiceState.outstanding_amount > 0
        ).all()

    @staticmethod
    def get_by_source_id(db: Session, source_id: int):
        return db.query(APInvoiceState).filter(
            APInvoiceState.source_invoice_id == source_id
        ).first()

    @staticmethod
    def create(db: Session, data: dict):
        obj = APInvoiceState(**data)
        db.add(obj)
        return obj

    @staticmethod
    def update_outstanding(db: Session, source_id: int, amount: float):
        obj = APInvoiceStateRepo.get_by_source_id(db, source_id)
        if obj:
            obj.outstanding_amount -= amount
            return obj

    def update_after_payment(db, invoice_id, new_outstanding_foreign, new_base_outstanding, realized_fx, payment_rate):

        db.execute(text("""
            UPDATE ap_invoice_state
            SET 
                outstanding_amount = :foreign,
                base_outstanding = :base,
                realized_fx_total = COALESCE(realized_fx_total,0) + :fx,
                last_payment_rate = :rate
            WHERE source_invoice_id = :id
        """), {
            "foreign": new_outstanding_foreign,
            "base": new_base_outstanding,
            "fx": float(realized_fx),
            "rate": float(payment_rate),
            "id": invoice_id
        })