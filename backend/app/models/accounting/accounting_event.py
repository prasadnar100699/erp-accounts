# backend/app/models/accounting/accounting_event.py
"""
Accounting Event Model

Defines business event types that trigger automatic journal creation.
Examples: SALES_INVOICE, PURCHASE_INVOICE, CUSTOMER_PAYMENT, SUPPLIER_PAYMENT, EXPENSE

This table allows the system to be fully configurable without hardcoding event types.
"""

from sqlalchemy import Column, Integer, String, Boolean, DateTime, Text
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.db.base import Base


class AccountingEvent(Base):
    """
    Master table for accounting event types.
    
    An event represents a business transaction that triggers automatic journal creation.
    Each event has mapping lines that determine which accounts to debit/credit.
    """
    
    __tablename__ = "accounting_event"

    id = Column(Integer, primary_key=True, index=True)
    
    # Unique code for the event (e.g., SALES_INVOICE, PURCHASE_INVOICE)
    event_code = Column(
        String(50),
        unique=True,
        nullable=False,
        index=True,
        comment="Unique identifier for event type"
    )
    
    # Human-readable name
    event_name = Column(
        String(100),
        nullable=False,
        comment="Display name for the event"
    )
    
    # Detailed description
    description = Column(
        Text,
        nullable=True,
        comment="Business logic description of this event"
    )
    
    # Whether this event is active
    is_active = Column(
        Boolean,
        server_default="1",
        nullable=False,
        index=True
    )
    
    # Audit columns
    created_at = Column(DateTime, server_default=func.now(), nullable=False)
    updated_at = Column(
        DateTime,
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False
    )
    created_by = Column(Integer, nullable=True)
    updated_by = Column(Integer, nullable=True)

    # Relationships
    mapping_lines = relationship(
        "AccountingEventMappingLine",
        back_populates="accounting_event",
        cascade="all, delete-orphan"
    )

    def __repr__(self):
        return f"<AccountingEvent {self.event_code} id={self.id}>"

    def to_dict(self, include_mappings=False):
        """Convert to dictionary representation."""
        data = {
            "id": self.id,
            "event_code": self.event_code,
            "event_name": self.event_name,
            "description": self.description,
            "is_active": self.is_active,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }
        
        if include_mappings:
            data["mapping_lines"] = [
                line.to_dict(include_account=True) 
                for line in sorted(self.mapping_lines, key=lambda x: x.sequence)
            ]
        
        return data
