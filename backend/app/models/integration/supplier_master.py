from sqlalchemy import Column, BigInteger, String, Integer, DateTime, Boolean
from sqlalchemy.orm import declarative_base

ExternalSupplierBase = declarative_base()

class ExternalSupplierMaster(ExternalSupplierBase):
    __tablename__ = "supplier_master"
    supplier_key = Column(BigInteger, primary_key=True, autoincrement=True)
    supplier_name = Column(String(255), nullable=False)
    # ...other fields as needed...
