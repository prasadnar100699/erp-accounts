# backend/app/repositories/ap_note_repo.py
from sqlalchemy.orm import Session
from typing import List, Optional
from app.models.ap.ap_notes import APNote
from app.models.ap.ap_note_adjustments import APNoteAdjustment
from app.models.ap.ap_note_items import APNoteItem
from app.schemas.ap.note import APNoteCreate


class APNoteRepository:
    def __init__(self, db: Session):
        self.db = db
    def create_note(
        self,
        data: APNoteCreate,
        created_by: int,
        fiscal_period_id: int | None = None
    ) -> APNote:
        """Create a new AP Note with adjustments and items"""
        note = APNote(
            company_key=data.company_key,
            fiscal_period_id=fiscal_period_id,
            note_type=data.note_type,
            transaction_mode=data.transaction_mode,
            supplier_id=data.supplier_id,
            reference_type=data.reference_type,
            reference_invoice_id=data.reference_invoice_id,
            amount=data.amount,
            tax_amount=data.tax_amount,
            total_amount=data.total_amount,
            currency=data.currency,
            fx_rate=data.fx_rate,
            base_amount=data.base_amount,
            tax_code_id=data.tax_code_id,
            document_date=data.document_date,
            posting_date=data.posting_date,
            remarks=data.remarks,
            description=data.description,
            bank_key=data.bank_key,
            status=data.status or "DRAFT",
            created_by=created_by,
        )
        self.db.add(note)
        self.db.flush()
        # Create Adjustments
        for adj in data.adjustments:
            adjustment = APNoteAdjustment(
                note_id=note.id,
                invoice_id=adj.invoice_id,
                adjusted_amount=adj.adjusted_amount
            )
            self.db.add(adjustment)
        # Create Items
        for item in data.items:
            note_item = APNoteItem(
                note_id=note.id,
                company_key=data.company_key,
                item_id=item.item_id,
                quantity=item.quantity,
                rate=item.rate,
                amount=item.amount,
                invoice_item_id=item.invoice_item_id
            )
            self.db.add(note_item)
        self.db.flush()
        return note

    def get_by_id(self, note_id: int) -> Optional[APNote]:
        return self.db.query(APNote).filter(APNote.id == note_id).first()

    def list_notes(self, note_type: Optional[str] = None, 
                   transaction_mode: Optional[str] = None, 
                   supplier_id: Optional[int] = None) -> List[APNote]:
        query = self.db.query(APNote)
        if note_type:
            query = query.filter(APNote.note_type == note_type)
        if transaction_mode:
            query = query.filter(APNote.transaction_mode == transaction_mode)
        if supplier_id:
            query = query.filter(APNote.supplier_id == supplier_id)
        return query.order_by(APNote.id.desc()).all()