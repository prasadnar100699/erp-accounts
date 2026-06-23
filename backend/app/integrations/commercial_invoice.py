# app/models/integration/commercial_invoice.py
"""
SQLAlchemy model for the commercial_invoice table in INVENTORY_DB_NAME schema.

This model represents external/supplier commercial invoices that come from
the purchase/inventory system and need to be synced to accounting.
"""

from sqlalchemy import (
    Column,
    BigInteger,
    Integer,
    String,
    Date,
    DateTime,
    Numeric,
    Boolean,
)
from sqlalchemy.orm import declarative_base

Base = declarative_base()


class ExternalCommercialInvoice(Base):
    """
    Model mapping to alchem_Inventory.commercial_invoice
    Used mainly for GRN → Accounting sync process.
    """

    __tablename__ = "commercial_invoice"
    from app.core.config import settings
    __table_args__ = {"schema": settings.INVENTORY_DB_NAME, "extend_existing": True}

    # Primary key
    commercial_invoice_key = Column(
        BigInteger, primary_key=True, autoincrement=True, index=True
    )

    # Core invoice fields
    invoice_number = Column(String(255), nullable=False, index=True)
    invoice_date = Column(Date, nullable=True)

    # Supplier & company linkage
    supplier_key = Column(BigInteger, nullable=False, index=True)
    company_key = Column(BigInteger, nullable=False, server_default="1")

    # Amounts
    gross_amount = Column(Numeric(19, 4), nullable=True)
    tax_amount = Column(Numeric(19, 4), nullable=True)
    total_amount = Column(Numeric(19, 4), nullable=True)
    round_off = Column(Numeric(19, 4), nullable=True)
    other_charges = Column(Numeric(19, 4), nullable=True)
    other_tax_per = Column(Numeric(19, 2), nullable=True)
    other_tax_amount = Column(Numeric(19, 4), nullable=True)
    round_off_other = Column(Numeric(19, 4), nullable=True)

    # Shipment / status tracking
    shipment_status = Column(String(255), nullable=True, index=True)
    status = Column(Integer, nullable=True)  # general status field
    payment_approval_status = Column(String(255), nullable=True)

    # Accounting sync flag - matches TINYINT(1) in DB
    accounting_posted = Column(
        Boolean,
        nullable=False,
        default=False,
        server_default="0",
        comment="Whether this invoice has been posted to accounting system"
    )
    # Alternative if you prefer explicit int:
    # accounting_posted = Column(Integer, nullable=False, default=0, server_default="0")

    # Other metadata
    date_of_order = Column(DateTime, nullable=True)
    no_of_cartons = Column(String(255), nullable=True)
    no_of_pallets = Column(String(255), nullable=True)
    pack_narration = Column(String(255), nullable=True)
    total_vol = Column(String(255), nullable=True)
    total_weight = Column(String(255), nullable=True)

    # Linking / reference fields
    sup_prof_inv_key = Column(BigInteger, nullable=False, index=True)
    linked_document = Column(Boolean, nullable=False, server_default="0")
    pending_by = Column(String(255), nullable=False, server_default="")
    user_key = Column(BigInteger, nullable=True)
    other_charges_keys = Column(String(255), nullable=True)
    other_charges_amount = Column(String(255), nullable=True)

    def __repr__(self):
        return (
            f"<ExternalCommercialInvoice(key={self.commercial_invoice_key}, "
            f"inv={self.invoice_number}, "
            f"supplier={self.supplier_key}, "
            f"status={self.shipment_status}, "
            f"posted={self.accounting_posted})>"
        )