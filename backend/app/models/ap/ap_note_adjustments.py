# backend/app/models/ap/ap_note_adjustments.py

from sqlalchemy import (
    Column,
    BigInteger,
    Numeric,
    ForeignKey,
    DateTime
)

from sqlalchemy.orm import relationship

from app.db.base import Base


class APNoteAdjustment(Base):
    __tablename__ = "ap_note_adjustments"

    # ───────────────────────────────────────────────
    # PRIMARY KEY
    # ───────────────────────────────────────────────

    id = Column(
        BigInteger,
        primary_key=True,
        index=True,
        autoincrement=True
    )

    # ───────────────────────────────────────────────
    # NOTE REFERENCE
    # ───────────────────────────────────────────────

    note_id = Column(
        BigInteger,
        ForeignKey(
            "ap_notes.id",
            ondelete="CASCADE"
        ),
        nullable=False,
        index=True
    )

    # ───────────────────────────────────────────────
    # AP INVOICE STATE REFERENCE
    # IMPORTANT:
    # This stores ap_invoice_state.id
    # NOT raw purchase invoice id
    # ───────────────────────────────────────────────

    invoice_id = Column(
        BigInteger,
        ForeignKey(
            "ap_invoice_state.id",
            ondelete="RESTRICT"
        ),
        nullable=False,
        index=True
    )

    # ───────────────────────────────────────────────
    # ADJUSTMENT AMOUNT
    # ───────────────────────────────────────────────

    adjusted_amount = Column(
        Numeric(18, 2),
        nullable=False
    )

    # ───────────────────────────────────────────────
    # AUDIT
    # ───────────────────────────────────────────────

    created_at = Column(
        DateTime,
        server_default="CURRENT_TIMESTAMP"
    )

    # ───────────────────────────────────────────────
    # RELATIONSHIPS
    # ───────────────────────────────────────────────

    note = relationship(
        "APNote",
        back_populates="adjustments",
        lazy="select"
    )

    invoice = relationship(
        "APInvoiceState",
        back_populates="adjustments",
        lazy="select"
    )

    # ───────────────────────────────────────────────
    # OPTIONAL HELPER METHODS
    # ───────────────────────────────────────────────

    def __repr__(self):
        return (
            f"<APNoteAdjustment("
            f"id={self.id}, "
            f"note_id={self.note_id}, "
            f"invoice_id={self.invoice_id}, "
            f"adjusted_amount={self.adjusted_amount}"
            f")>"
        )