# backend/app/models/ap/ap_notes.py

from sqlalchemy import (
    Column,
    BigInteger,
    Integer,
    String,
    Numeric,
    Date,
    DateTime,
    ForeignKey,
    Enum,
    Text
)

from sqlalchemy.orm import relationship

from app.db.base import Base


class APNote(Base):
    __tablename__ = "ap_notes"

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
    # BASIC INFORMATION
    # ───────────────────────────────────────────────

    company_key = Column(
        BigInteger,
        nullable=False,
        index=True
    )

    fiscal_period_id = Column(
        Integer,
        nullable=True,
        index=True
    )

    note_type = Column(
        Enum(
            "CREDIT",
            "DEBIT",
            name="ap_note_type"
        ),
        nullable=False,
        index=True
    )

    transaction_mode = Column(
        Enum(
            "FINANCIAL",
            "INVENTORY",
            name="ap_note_mode"
        ),
        nullable=False
    )

    supplier_id = Column(
        BigInteger,
        nullable=False,
        index=True
    )

    # ───────────────────────────────────────────────
    # REFERENCE INFORMATION
    # IMPORTANT:
    # reference_invoice_id stores
    # ap_invoice_state.id
    # NOT raw purchase invoice id
    # ───────────────────────────────────────────────

    reference_type = Column(
        Enum(
            "INVOICE",
            "ON_ACCOUNT",
            name="ap_note_ref"
        ),
        nullable=False,
        index=True
    )

    reference_invoice_id = Column(
        BigInteger,
        ForeignKey("ap_invoice_state.id"),
        nullable=True,
        index=True
    )

    # ───────────────────────────────────────────────
    # DESCRIPTION / BANK
    # ───────────────────────────────────────────────

    description = Column(
        Text,
        nullable=True
    )

    bank_key = Column(
        Integer,
        nullable=True,
        index=True
    )

    remarks = Column(
        String(500),
        nullable=True,
        index=True
    )

    # ───────────────────────────────────────────────
    # STATUS
    # DRAFT     → Not posted
    # POSTED    → GL + inventory updated
    # CANCELLED → Reversed/cancelled
    # ───────────────────────────────────────────────

    status = Column(
        Enum(
            "DRAFT",
            "POSTED",
            "CANCELLED",
            name="ap_note_status"
        ),
        default="DRAFT",
        nullable=True,
        index=True
    )

    # ───────────────────────────────────────────────
    # AMOUNTS
    # ───────────────────────────────────────────────

    amount = Column(
        Numeric(18, 2),
        nullable=False
    )

    tax_amount = Column(
        Numeric(18, 2),
        default=0.00
    )

    total_amount = Column(
        Numeric(18, 2),
        nullable=False
    )

    # ───────────────────────────────────────────────
    # FX + TAX
    # ───────────────────────────────────────────────

    currency = Column(
        String(10),
        nullable=False,
        default="INR"
    )

    fx_rate = Column(
        Numeric(18, 6),
        nullable=True
    )

    base_amount = Column(
        Numeric(18, 2),
        nullable=False
    )

    tax_code_id = Column(
        Integer,
        nullable=True
    )

    # ───────────────────────────────────────────────
    # DATES
    # document_date → document creation date
    # posting_date  → accounting posting date
    # ───────────────────────────────────────────────

    document_date = Column(
        Date,
        nullable=False,
        index=True
    )

    posting_date = Column(
        Date,
        nullable=True
    )

    # ───────────────────────────────────────────────
    # OPTIONAL FUTURE FIELD
    # Recommended for ERP reporting
    # Uncomment after DB migration if needed
    # ───────────────────────────────────────────────

    # voucher_number = Column(
    #     String(50),
    #     unique=True,
    #     nullable=True,
    #     index=True
    # )

    # ───────────────────────────────────────────────
    # AUDIT FIELDS
    # ───────────────────────────────────────────────

    created_at = Column(
        DateTime,
        server_default="CURRENT_TIMESTAMP"
    )

    created_by = Column(
        Integer,
        nullable=True
    )

    updated_at = Column(
        DateTime,
        server_default="CURRENT_TIMESTAMP",
        onupdate="CURRENT_TIMESTAMP"
    )

    updated_by = Column(
        Integer,
        nullable=True
    )

    # ───────────────────────────────────────────────
    # RELATIONSHIPS
    # ───────────────────────────────────────────────

    adjustments = relationship(
        "APNoteAdjustment",
        back_populates="note",
        cascade="all, delete-orphan",
        lazy="select"
    )

    items = relationship(
        "APNoteItem",
        back_populates="note",
        cascade="all, delete-orphan",
        lazy="select"
    )

    reference_invoice = relationship(
        "APInvoiceState",
        foreign_keys=[reference_invoice_id],
        lazy="select"
    )

    # ───────────────────────────────────────────────
    # HELPER METHODS
    # ───────────────────────────────────────────────

    @property
    def is_draft(self):
        return self.status == "DRAFT"

    @property
    def is_posted(self):
        return self.status == "POSTED"

    @property
    def is_cancelled(self):
        return self.status == "CANCELLED"

    def __repr__(self):
        return (
            f"<APNote("
            f"id={self.id}, "
            f"note_type={self.note_type}, "
            f"status={self.status}, "
            f"supplier_id={self.supplier_id}, "
            f"total_amount={self.total_amount}"
            f")>"
        )