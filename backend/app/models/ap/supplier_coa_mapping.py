# backend/app/models/ap/supplier_coa_mapping.py
"""
Supplier â†’ Chart of Accounts Mapping
Maps inventory supplier_key to its payable ledger in COA.
Auto-created on first transaction (payment/invoice) for the supplier.
"""

from sqlalchemy import Column, BigInteger, Integer, String, DateTime, ForeignKey
from sqlalchemy.sql import func
from app.db.base import Base


class SupplierCoaMapping(Base):
    __tablename__ = "supplier_coa_mapping"

    id = Column(
        BigInteger,
        primary_key=True,
        autoincrement=True,
        index=True,
        comment="Internal PK"
    )

    supplier_key = Column(
        Integer,
        nullable=False,
        unique=True,
        index=True,
        comment="Supplier key from inventory.supplier_master"
    )

    coa_account_id = Column(
        Integer,
        ForeignKey("chart_of_accounts.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
        comment="Payable ledger account ID in COA"
    )

    company_key = Column(
        String(50),
        nullable=False,
        default="1",
        index=True,
        comment="Company identifier (multi-company support)"
    )

    created_at = Column(
        DateTime,
        server_default=func.current_timestamp(),
        nullable=False
    )

    updated_at = Column(
        DateTime,
        server_default=func.current_timestamp(),
        onupdate=func.current_timestamp(),
        nullable=False
    )

    def __repr__(self):
        return f"<SupplierCoaMapping(supplier={self.supplier_key}, coa={self.coa_account_id})>"