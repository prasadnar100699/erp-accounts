# backend/app/models/accounting/fx_daily_rate.py
from sqlalchemy import (
    Column,
    BigInteger,
    String,
    Date,
    DateTime,
    Numeric,
    UniqueConstraint,
    func
)

from app.db.base import Base


class FXDailyRate(Base):
    __tablename__ = "fx_daily_rates"

    rate_id = Column(
        BigInteger,
        primary_key=True,
        autoincrement=True
    )

    company_key = Column(
        BigInteger,
        nullable=False,
        index=True
    )

    rate_date = Column(
        Date,
        nullable=False
    )

    currency_code = Column(
        String(10),
        nullable=False
    )

    exchange_rate = Column(
        Numeric(18, 6),
        nullable=False
    )

    created_at = Column(
        DateTime,
        server_default=func.now()
    )

    updated_at = Column(
        DateTime,
        server_default=func.now(),
        onupdate=func.now()
    )

    __table_args__ = (
        UniqueConstraint(
            "company_key",
            "rate_date",
            "currency_code",
            name="uq_fx_daily_rate"
        ),
    )

    def __repr__(self):
        return (
            f"<FXDailyRate("
            f"id={self.rate_id}, "
            f"company={self.company_key}, "
            f"date={self.rate_date}, "
            f"currency={self.currency_code}, "
            f"rate={self.exchange_rate}"
            f")>"
        )