from sqlalchemy import Column, Integer, String, Numeric

from app.db.base import Base

class TaxCode(Base):
    __tablename__ = "tax_codes"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(50), unique=True)
    rate = Column(Numeric(5, 2), nullable=False)
    description = Column(String(255))