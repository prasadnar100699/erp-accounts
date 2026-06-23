# backend/app/models/ap/ap_note_items.py

from sqlalchemy import (
    Column,
    BigInteger,
    Numeric,
    ForeignKey,
    DateTime
)

from sqlalchemy.orm import relationship

from app.db.base import Base


class APNoteItem(Base):
    __tablename__ = "ap_note_items"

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
    # COMPANY
    # ───────────────────────────────────────────────

    company_key = Column(
        BigInteger,
        nullable=False,
        index=True
    )

    # ───────────────────────────────────────────────
    # ITEM / PRODUCT
    # product_master.product_key
    # ───────────────────────────────────────────────

    item_id = Column(
        BigInteger,
        nullable=False,
        index=True
    )

    # ───────────────────────────────────────────────
    # QUANTITY & PRICING
    # ───────────────────────────────────────────────

    quantity = Column(
        Numeric(18, 4),
        nullable=False
    )

    rate = Column(
        Numeric(18, 2),
        nullable=False
    )

    amount = Column(
        Numeric(18, 2),
        nullable=False
    )

    # ───────────────────────────────────────────────
    # OPTIONAL CALCULATED VALUES
    # Recommended for reporting
    # Uncomment after DB migration if needed
    # ───────────────────────────────────────────────

    # unit_price = Column(
    #     Numeric(18, 2),
    #     nullable=True
    # )

    # tax_per = Column(
    #     Numeric(18, 2),
    #     nullable=True
    # )

    # tax_amount = Column(
    #     Numeric(18, 2),
    #     nullable=True
    # )

    # net_amount = Column(
    #     Numeric(18, 2),
    #     nullable=True
    # )

    # ───────────────────────────────────────────────
    # SOURCE INVOICE ITEM
    # commercial_invoice_details.comm_inv_details_key
    # ───────────────────────────────────────────────

    invoice_item_id = Column(
        BigInteger,
        nullable=True,
        index=True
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
        back_populates="items",
        lazy="select"
    )

    # Optional future relationship
    # product = relationship(
    #     "Product",
    #     lazy="select"
    # )

    # ───────────────────────────────────────────────
    # HELPER METHODS
    # ───────────────────────────────────────────────

    @property
    def total_value(self):
        try:
            return float(self.quantity or 0) * float(self.rate or 0)
        except Exception:
            return 0

    def __repr__(self):
        return (
            f"<APNoteItem("
            f"id={self.id}, "
            f"note_id={self.note_id}, "
            f"item_id={self.item_id}, "
            f"quantity={self.quantity}, "
            f"rate={self.rate}, "
            f"amount={self.amount}"
            f")>"
        )