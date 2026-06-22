from sqlalchemy import Column, Integer, String

from app.db.base import Base

class Customer(Base):
    __tablename__ = "customers"

    id = Column(Integer, primary_key=True, index=True)
    external_id = Column(String(50), unique=True)
    name = Column(String(100), nullable=False)
    currency = Column(String(3))
    # Cached fields from external system