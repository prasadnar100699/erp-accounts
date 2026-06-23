# backend/app/models/accounting/fx_rate_history.py
from sqlalchemy import (
    Column,
    BigInteger,
    String,
    DateTime,
    DECIMAL,
    Text
)
from sqlalchemy.sql import func

from app.db.base import Base


class FXRateHistory(Base):
    __tablename__ = "fx_rate_history"

    history_id = Column(
        BigInteger,
        primary_key=True,
        autoincrement=True
    )

    company_key = Column(
        BigInteger,
        nullable=False,
        index=True
    )

    # AP / AR
    source_type = Column(
        String(20),
        nullable=False
    )

    source_invoice_id = Column(
        BigInteger,
        nullable=True,
        index=True
    )

    currency_code = Column(
        String(10),
        nullable=False
    )

    # INVOICE / PAYMENT / REVALUATION
    rate_type = Column(
        String(20),
        nullable=False
    )

    old_rate = Column(
        DECIMAL(18, 6),
        nullable=True
    )

    new_rate = Column(
        DECIMAL(18, 6),
        nullable=True
    )

    changed_by = Column(
        BigInteger,
        nullable=True
    )

    change_reason = Column(
        Text,
        nullable=True
    )

    created_at = Column(
        DateTime,
        server_default=func.now()
    )

    def __repr__(self):
        return (
            f"<FXRateHistory("
            f"id={self.history_id}, "
            f"source_type={self.source_type}, "
            f"invoice_id={self.source_invoice_id}, "
            f"currency={self.currency_code}, "
            f"rate_type={self.rate_type}, "
            f"old_rate={self.old_rate}, "
            f"new_rate={self.new_rate}"
            f")>"
        )