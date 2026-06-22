from sqlalchemy import Column, Integer, String, Text
from sqlalchemy.ext.declarative import declarative_base
from app.core.config import settings

ExternalBase = declarative_base()

class ExternalPaymentMode(ExternalBase):
    __tablename__ = "payment_mode_master"
    __table_args__ = {'schema': settings.INVENTORY_DB_NAME}
    payment_mode_id = Column(Integer, primary_key=True, autoincrement=True)
    payment_mode = Column(String(100), nullable=False)
    column1 = Column(String(100), nullable=True)
    column2 = Column(String(100), nullable=True)
    column3 = Column(String(100), nullable=True)
    expense_flag = Column(String(10), nullable=True)
    vendor_payment = Column(String(10), nullable=True)
    customer_payment = Column(String(10), nullable=True)
