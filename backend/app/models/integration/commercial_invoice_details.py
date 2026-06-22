from sqlalchemy import Column, BigInteger, String, Date, Numeric, Boolean
from sqlalchemy.orm import declarative_base

ExternalInvoiceBase = declarative_base()

class ExternalCommercialInvoiceDetails(ExternalInvoiceBase):
    __tablename__ = "commercial_invoice_details"

    comm_inv_details_key = Column(BigInteger, primary_key=True, autoincrement=True)
    commercial_invoice_key = Column(BigInteger, nullable=False)
    sup_prof_inv_details_key = Column(BigInteger)
    product_key = Column(BigInteger)
    inv_qty = Column(Numeric(19, 4))
    unit_price = Column(Numeric(19, 4))
    amount = Column(Numeric(19, 4))
    tax_per = Column(Numeric(19, 2))
    tax_amount = Column(Numeric(19, 4))
    net_amount = Column(Numeric(19, 4))
    balance_qty = Column(Numeric(19, 4))
    is_dpav = Column(Boolean)
    is_foc = Column(Boolean)
    is_rce = Column(Boolean)
    is_reambursible = Column(Boolean)
    expiry_date = Column(Date)
    manufacture_date = Column(Date)
