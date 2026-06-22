from sqlalchemy import Column, BigInteger, String, Date, Numeric, SmallInteger, DateTime, Text
from sqlalchemy.ext.declarative import declarative_base
from app.core.config import settings

ExternalBase = declarative_base()

class SupProfInv(ExternalBase):
    __tablename__ = "sup_prof_inv"
    __table_args__ = {'schema': settings.INVENTORY_DB_NAME}
    sup_prof_inv_key = Column(BigInteger, primary_key=True, autoincrement=True)
    sup_prof_inv_no = Column(String(255), nullable=False)
    # ...other fields...
    payment_terms = Column(String(255), nullable=True)

class PaymentTerms(ExternalBase):
    __tablename__ = "payment_terms"
    __table_args__ = {'schema': settings.INVENTORY_DB_NAME}
    payment_terms_id = Column(BigInteger, primary_key=True, autoincrement=True)
    name = Column(String(255), nullable=False)
    days = Column(BigInteger, nullable=True, default=0)
    description = Column(String(255), nullable=True)
    company_key = Column(BigInteger, nullable=False)
    payment_percentage = Column(String(255), nullable=True, default='0')
    active_status = Column(SmallInteger, nullable=True)
