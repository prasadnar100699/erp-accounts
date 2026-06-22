from sqlalchemy import Column, Integer, Date, Numeric, ForeignKey, String

from app.db.base import Base

class FXRevaluation(Base):
    __tablename__ = "fx_revaluations"

    id = Column(Integer, primary_key=True, index=True)
    date = Column(Date, nullable=False)
    currency = Column(String(3), nullable=False)
    rate = Column(Numeric(10, 6), nullable=False)
    gain_loss = Column(Numeric(15, 2), default=0)
    journal_entry_id = Column(Integer, ForeignKey("journal_entries.id"))