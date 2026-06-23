from sqlalchemy import (
    Column,
    BigInteger,
    String,
    Date,
    DateTime,
    DECIMAL,
    ForeignKey
)
from sqlalchemy.sql import func

from app.db.base import Base


# ───────────────────────────────────────────────
# FX REVALUATION RUN (HEADER)
# ───────────────────────────────────────────────
class FXRevaluationRun(Base):
    __tablename__ = "fx_revaluation_run"

    id = Column(BigInteger, primary_key=True, index=True)

    company_key = Column(BigInteger, nullable=False)

    module = Column(
        String(10),
        nullable=False
    )  # AR / AP

    revaluation_date = Column(
        Date,
        nullable=False
    )

    total_gain = Column(
        DECIMAL(18, 2),
        default=0
    )

    total_loss = Column(
        DECIMAL(18, 2),
        default=0
    )

    status = Column(
        String(20),
        default="POSTED"
    )  # POSTED / REVERSED

    created_by = Column(
        BigInteger,
        nullable=True
    )

    # ---------------------------------------
    # Reversal Tracking
    # ---------------------------------------

    reversed_by = Column(
        BigInteger,
        nullable=True
    )

    reversed_at = Column(
        DateTime,
        nullable=True
    )

    reversal_run_id = Column(
        BigInteger,
        nullable=True
    )

    reversal_journal_id = Column(
        BigInteger,
        nullable=True
    )

    reversal_reason = Column(
        String(500),
        nullable=True
    )

    created_at = Column(
        DateTime,
        server_default=func.now()
    )


# ───────────────────────────────────────────────
# FX REVALUATION LINE (DETAIL)
# ───────────────────────────────────────────────
class FXRevaluationLine(Base):
    __tablename__ = "fx_revaluation_lines"

    id = Column(
        BigInteger,
        primary_key=True,
        index=True
    )

    run_id = Column(
        BigInteger,
        ForeignKey("fx_revaluation_run.id")
    )

    source_invoice_id = Column(
        BigInteger,
        nullable=False
    )

    party_key = Column(
        BigInteger,
        nullable=False
    )

    old_rate = Column(
        DECIMAL(18, 6),
        nullable=False
    )

    new_rate = Column(
        DECIMAL(18, 6),
        nullable=False
    )

    foreign_amount = Column(
        DECIMAL(18, 2),
        nullable=False
    )

    variance = Column(
        DECIMAL(18, 2),
        nullable=False
    )

    created_at = Column(
        DateTime,
        server_default=func.now()
    )