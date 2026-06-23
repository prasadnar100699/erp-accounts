# backend/app/models/masters/fiscal_period.py
"""
Fiscal Period Model - Defines accounting fiscal years/periods for each company.
Jan-Dec format (can extend for custom fiscal years later).
"""

from sqlalchemy import Column, Integer, String, Date, DateTime, Boolean, Index, text
from sqlalchemy.sql import func
from app.db.base import Base


class FiscalPeriod(Base):
    __tablename__ = "fiscal_periods"

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    
    # Company Reference (for multi-company support)
    company_key = Column(Integer, nullable=False, index=True)
    
    # Fiscal Year
    year = Column(Integer, nullable=False)  # 2026, 2027, etc.
    
    # Period Dates (Jan 1 - Dec 31 by default)
    start_date = Column(Date, nullable=False)
    end_date = Column(Date, nullable=False)
    
    # Display Name
    period_name = Column(String(100), nullable=False)  # "FY 2026", "2026-2027", etc.
    
    # Period Status
    status = Column(String(20), nullable=False, server_default="OPEN")  # OPEN, CLOSED
    locked = Column(Boolean, nullable=False, server_default=text("0"))  # Can't post to locked period
    
    # Audit Fields
    created_at = Column(DateTime, server_default=func.now(), nullable=False)
    created_by = Column(Integer, nullable=True)
    updated_at = Column(DateTime, onupdate=func.now(), nullable=True)
    updated_by = Column(Integer, nullable=True)
    
    # Indexes
    __table_args__ = (
        Index('idx_fiscal_period_company_year', 'company_key', 'year'),
        Index('idx_fiscal_period_year', 'year'),
        {"mysql_engine": "InnoDB"},
    )

    def __repr__(self):
        return f"<FiscalPeriod id={self.id} year={self.year} company_key={self.company_key}>"
