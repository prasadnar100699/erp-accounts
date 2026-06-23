from sqlalchemy import Column, BigInteger, SmallInteger, Numeric, DateTime, String
from app.db.base import Base


class ForexRateMaster(Base):
    __tablename__ = "forex_rate_master"

    forex_rate_key = Column(BigInteger, primary_key=True, index=True)
    active_status = Column(SmallInteger, default=1)
    company_key = Column(BigInteger, nullable=False)
    currency_key = Column(BigInteger, nullable=True)
    forex_rate_avg = Column(Numeric(19, 4), nullable=True)
    forex_rate_byr = Column(Numeric(19, 4), nullable=True)
    forex_rate_slr = Column(Numeric(19, 4), nullable=True)
    forex_rate_date = Column(DateTime, nullable=True)
    is_delete = Column(SmallInteger, default=0)
    market_rate = Column(Numeric(19, 4), nullable=True)
