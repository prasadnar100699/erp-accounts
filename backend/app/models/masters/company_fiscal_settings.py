# backend/app/models/masters/company_fiscal_settings.py
"""
Company Fiscal Settings Model - Tracks current active fiscal period per company.
Used to auto-filter data when fiscal_period_id not explicitly provided.
"""

from sqlalchemy import Column, Integer, ForeignKey, DateTime, Index, text
from sqlalchemy.sql import func
from app.db.base import Base


class CompanyFiscalSettings(Base):
    __tablename__ = "company_fiscal_settings"

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    
    # Company Reference (unique - one setting per company)
    company_key = Column(Integer, nullable=False, unique=True, index=True)
    
    # Current Active Fiscal Period (FK to fiscal_periods.id)
    current_fiscal_period_id = Column(Integer, ForeignKey("fiscal_periods.id"), nullable=True)
    
    # Fiscal Year Configuration (Jan-Dec by default)
    fiscal_year_start_month = Column(Integer, nullable=False, server_default="1")   # 1 = January
    fiscal_year_end_month = Column(Integer, nullable=False, server_default="12")    # 12 = December
    
    # Audit Fields
    created_at = Column(DateTime, server_default=func.now(), nullable=False)
    created_by = Column(Integer, nullable=True)
    updated_at = Column(DateTime, onupdate=func.now(), nullable=True)
    updated_by = Column(Integer, nullable=True)
    
    # Indexes
    __table_args__ = (
        Index('idx_company_fiscal_settings_company_key', 'company_key'),
        {"mysql_engine": "InnoDB"},
    )

    def __repr__(self):
        return f"<CompanyFiscalSettings company_key={self.company_key} current_period={self.current_fiscal_period_id}>"
