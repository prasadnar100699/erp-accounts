from sqlalchemy import Column, Integer, Date, Numeric, String, ForeignKey

from app.db.base import Base

class SupplierPayment(Base):
    __tablename__ = "supplier_payments"

    id = Column(Integer, primary_key=True, index=True)
    supplier_id = Column(Integer, ForeignKey("suppliers.id"), nullable=False)
    date = Column(Date, nullable=False)
    amount = Column(Numeric(15, 2), nullable=False)
    currency = Column(String(3), nullable=False)
    method = Column(String(50))
    bank_charges = Column(Numeric(15, 2), default=0)
    journal_entry_id = Column(Integer, ForeignKey("journal_entries.id"))