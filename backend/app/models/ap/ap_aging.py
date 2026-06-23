from sqlalchemy import Column, Integer, Date, Numeric, ForeignKey

from app.db.base import Base

class APAging(Base):
    __tablename__ = "ap_aging"

    id = Column(Integer, primary_key=True, index=True)
    supplier_id = Column(Integer, nullable=False)  # References external supplier_key (not a FK constraint)
    snapshot_date = Column(Date, nullable=False)
    fiscal_period_id = Column(Integer, nullable=True, index=True, comment="FK to fiscal_periods.id")
    current = Column(Numeric(15, 2), default=0)
    days_1_30 = Column(Numeric(15, 2), default=0)
    days_31_60 = Column(Numeric(15, 2), default=0)
    days_61_plus = Column(Numeric(15, 2), default=0)