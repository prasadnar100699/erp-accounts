# backend/app/models/masters/fx_account_mapping.py
from sqlalchemy import Column, BigInteger, String, DateTime
from sqlalchemy.sql import func
from app.db.base import Base


class FXAccountMapping(Base):
    __tablename__ = "fx_account_mapping"

    id = Column(BigInteger, primary_key=True, index=True)

    company_key = Column(BigInteger, nullable=False)
    module = Column(String(10), nullable=False)  # AR / AP

    gain_account_id = Column(BigInteger, nullable=False)
    loss_account_id = Column(BigInteger, nullable=False)

    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())