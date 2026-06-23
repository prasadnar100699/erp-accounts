# app/models/integration/commercial_invoice.py
from sqlalchemy import Column, BigInteger, String, Date, DateTime, Integer, Numeric, Boolean
from sqlalchemy.orm import declarative_base

# Create a separate base for external/integration models
ExternalInvoiceBase = declarative_base()

class ExternalCommercialInvoice(ExternalInvoiceBase):
    """
    Maps to commercial_invoice in INVENTORY_DB_NAME database.
    Contains invoice data from the purchase/inventory system.
    """
    __tablename__ = "commercial_invoice"

    commercial_invoice_key = Column(BigInteger, primary_key=True, autoincrement=True)
    invoice_number = Column(String(255), nullable=False)
    invoice_date = Column(Date)
    supplier_key = Column(BigInteger, nullable=False)
    sup_prof_inv_key = Column(BigInteger, nullable=False)
    status = Column(Integer)
    pending_by = Column(String(255), nullable=False)
    linked_document = Column(Boolean, default=False)
    total_amount = Column(Numeric(19, 4))
    tax_amount = Column(Numeric(19, 4))
    gross_amount = Column(Numeric(19, 4))
    round_off = Column(Numeric(19, 4))
    other_charges = Column(Numeric(19, 4))
    other_tax_per = Column(Numeric(19, 2))
    other_tax_amount = Column(Numeric(19, 4))
    round_off_other = Column(Numeric(19, 4))
    company_key = Column(BigInteger, nullable=False)
    shipment_status = Column(String(255))
    date_of_order = Column(DateTime)
    no_of_cartons = Column(String(255))
    no_of_pallets = Column(String(255))
    pack_narration = Column(String(255))
    total_vol = Column(String(255))
    total_weight = Column(String(255))
    user_key = Column(BigInteger)
    other_charges_keys = Column(String(255))
    other_charges_amount = Column(String(255))
    payment_approval_status = Column(String(255), nullable=True)  # NULL/"No Action Taken"/"Payment Pending"/"Approved"/"Payment Rejected"

    # New: Track if posted to accounting
    accounting_posted = Column(Boolean, default=False, server_default="0", nullable=False, comment="Set to True when posted to accounting")
