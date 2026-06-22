from sqlalchemy import Column, String, Date, Numeric

from app.db.base import Base

class ExchangeRate(Base):
    __tablename__ = "exchange_rates"

    base_currency = Column(String(3), primary_key=True)
    target_currency = Column(String(3), primary_key=True)
    date = Column(Date, primary_key=True)
    rate = Column(Numeric(10, 6), nullable=False)