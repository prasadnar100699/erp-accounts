# backend/app/models/exchange_rate.py
from sqlalchemy import Column, Integer, String, Date, DateTime, Numeric, Index
from sqlalchemy.sql import func
from app.db.base import Base


class ExchangeRate(Base):
    __tablename__ = "exchange_rates"

    id = Column(
        Integer,
        primary_key=True,
        autoincrement=True,
        index=True
    )

    currency_code = Column(
        String(10),
        nullable=False,
        index=True
    )

    rate = Column(
        Numeric(18, 6),          # Better to use Numeric instead of DECIMAL
        nullable=False
    )

    rate_date = Column(
        Date,
        nullable=False,
        index=True
    )

    source = Column(
        String(50),
        nullable=True
    )

    created_at = Column(
        DateTime,
        server_default=func.now(),
        nullable=False
    )

    # Optional: Add unique constraint to prevent duplicate rates for same currency + date
    __table_args__ = (
        Index(
            'uq_currency_date', 
            'currency_code', 
            'rate_date', 
            unique=True
        ),
    )

    def __repr__(self):
        return f"<ExchangeRate {self.currency_code} = {self.rate} on {self.rate_date}>"

    def to_dict(self):
        return {
            "id": self.id,
            "currency_code": self.currency_code,
            "rate": float(self.rate),
            "rate_date": self.rate_date.isoformat() if self.rate_date else None,
            "source": self.source,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }