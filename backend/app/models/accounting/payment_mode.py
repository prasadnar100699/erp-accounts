from sqlalchemy import Column, Integer, String, Text, ForeignKey, DateTime, Boolean, text
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.db.base import Base


class PaymentMode(Base):
    """
    Payment Methods/Modes that can be used for customer and supplier payments.
    
    This model maps payment methods to their corresponding ledger accounts,
    enabling automatic GL posting based on payment mode (e.g., cash, cheque,
    bank transfer, credit card).
    """
    
    __tablename__ = "payment_mode"
    
    id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String(100), nullable=False, unique=True, index=True)
    description = Column(Text, nullable=True)
    
    # Link to the ledger account for this payment mode
    # e.g., Cash payments → Cash in Hand account
    #       Bank Transfer → Bank Account
    #       Credit Card → Credit Card Payable account
    ledger_account_id = Column(
        Integer,
        ForeignKey("chart_of_accounts.id", ondelete="RESTRICT"),
        nullable=True,
        index=True,
        comment="GL account for posting this payment mode"
    )
    
    # Whether this payment mode is active
    is_active = Column(
        Boolean,
        server_default=text("1"),
        nullable=False,
        index=True
    )
    
    # Audit timestamps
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
    ledger_account = relationship(
        "ChartOfAccount",
        back_populates="payment_mode_mappings",
        foreign_keys=[ledger_account_id]
    )

    def __repr__(self):
        return f"<PaymentMode {self.name} id={self.id}>"

    def to_dict(self, include_account=False):
        """Convert to dictionary representation."""
        data = {
            "id": self.id,
            "name": self.name,
            "description": self.description,
            "ledger_account_id": self.ledger_account_id,
            "is_active": self.is_active,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }
        
        if include_account and self.ledger_account:
            data["ledger_account"] = {
                "id": self.ledger_account.id,
                "code": self.ledger_account.code,
                "name": self.ledger_account.name,
            }
        
        return data
