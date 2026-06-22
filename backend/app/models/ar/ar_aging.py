# backend/app/models/ar/ar_aging.py
from sqlalchemy import Column, Integer, BigInteger, Date, Numeric, ForeignKey, DateTime, text
from app.db.base import Base

class ARAging(Base):
    __tablename__ = "ar_aging"

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    
    # Changed to Integer to match customers.id (assuming it's INT)
    customer_id = Column(Integer, ForeignKey("customers.id"), nullable=False)
    
    snapshot_date = Column(Date, nullable=False)

    current = Column(Numeric(15, 2), server_default="0.00")
    days_1_30 = Column(Numeric(15, 2), server_default="0.00")
    days_31_60 = Column(Numeric(15, 2), server_default="0.00")
    days_61_plus = Column(Numeric(15, 2), server_default="0.00")

    created_at = Column(
        DateTime,
        server_default=text("CURRENT_TIMESTAMP"),
        nullable=False
    )
    updated_at = Column(
        DateTime,
        server_default=text("CURRENT_TIMESTAMP"),
        onupdate=text("CURRENT_TIMESTAMP"),
        nullable=False
    )

    __table_args__ = (
        {"mysql_engine": "InnoDB"},
    )