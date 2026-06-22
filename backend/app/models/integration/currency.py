# app/models/integration/currency.py
from sqlalchemy import Column, Integer, String, SmallInteger, Boolean
from sqlalchemy.orm import declarative_base

# Create a separate base for external/integration models
ExternalCurrencyBase = declarative_base()

class ExternalCurrency(ExternalCurrencyBase):
    """
    Maps to currency_master in user_service database.
    This is the source of truth for currency data.
    Uses a separate declarative base to avoid creating this table locally.
    """
    __tablename__ = "currency_master"

    currency_key = Column(Integer, primary_key=True, autoincrement=True)
    currency_name = Column(String(100), nullable=False)
    currency_code = Column(String(10), nullable=False)
    symbol = Column(String(10))
    country_key = Column(Integer)
    delete_flag = Column(Boolean, default=False)
    active_status = Column(SmallInteger, default=1)
