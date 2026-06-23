    # backend/app/models/accounting/journal_lines.py
from sqlalchemy import Column, Integer, Numeric, String, ForeignKey
from sqlalchemy.orm import relationship
from app.db.base import Base


class JournalLine(Base):
    __tablename__ = "journal_lines"

    id = Column(Integer, primary_key=True, index=True)
    
    journal_id = Column(
        Integer,
        ForeignKey("journal_entries.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )
    
    # Fiscal Period Reference
    fiscal_period_id = Column(Integer, nullable=True, index=True, comment="FK to fiscal_periods.id")
    
    account_id = Column(
        Integer,
        ForeignKey("chart_of_accounts.id", ondelete="RESTRICT"),
        nullable=False,
        index=True
    )
    
    debit  = Column(Numeric(15, 2), server_default="0.00", nullable=False)
    credit = Column(Numeric(15, 2), server_default="0.00", nullable=False)
    
    # Recommended: better description per line (helps audit & reports)
    line_description = Column(String(500), nullable=True)
    
    # Relationships
    journal = relationship("JournalEntry", back_populates="lines")
    account = relationship("ChartOfAccount", back_populates="journal_lines")  # add this backref if you want

    def __repr__(self):
        return f"<JournalLine j={self.journal_id} acc={self.account_id} dr={self.debit} cr={self.credit}>"