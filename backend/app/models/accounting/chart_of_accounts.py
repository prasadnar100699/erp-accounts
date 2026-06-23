# backend/app/models/accounting/chart_of_accounts.py

from typing import List, Dict, Optional, Any
from datetime import datetime

from sqlalchemy import (
Integer,
String,
Boolean,
ForeignKey,
DateTime,
text,
Index,
)

from sqlalchemy.orm import (
relationship,
Mapped,
mapped_column,
)

from app.db.base import Base

class ChartOfAccount(Base):
    __tablename__ = "chart_of_accounts"

    __table_args__ = (
        # Composite indexes for tree building and filtering
        Index("idx_coa_active_parent", "is_active", "parent_id"),
        Index("idx_coa_parent_code", "parent_id", "code"),
    {'extend_existing': True},
    )

    # ------------------------------------------------------------------
    # Primary Fields
    # ------------------------------------------------------------------

    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
        autoincrement=True,
    )

    code: Mapped[str] = mapped_column(
        String(50),
        unique=True,
        nullable=False,
        index=True,
    )

    name: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
    )

    description: Mapped[Optional[str]] = mapped_column(
        String(500),
        nullable=True,
    )

    account_type: Mapped[str] = mapped_column(
        String(50),
        nullable=False,
        index=True,
    )

    normal_balance: Mapped[Optional[str]] = mapped_column(
        String(10),
        nullable=True,
    )

    currency: Mapped[str] = mapped_column(
        String(10),
        default="INR",
        nullable=False,
    )

    # ------------------------------------------------------------------
    # Accounting Controls
    # ------------------------------------------------------------------

    allow_posting: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        server_default=text("0"),
    )

    is_group: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        server_default=text("0"),
    )

    is_locked: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        server_default=text("1"),
    )

    system_account: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        server_default=text("1"),
    )

    is_active: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        server_default=text("1"),
        index=True,
    )

    is_default_control: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        server_default=text("0"),
        index=True,
    )

    # ------------------------------------------------------------------
    # Hierarchy
    # ------------------------------------------------------------------

    parent_id: Mapped[Optional[int]] = mapped_column(
        Integer,
        ForeignKey("chart_of_accounts.id"),
        nullable=True,
        index=True,
    )

    parent: Mapped[Optional["ChartOfAccount"]] = relationship(
        "ChartOfAccount",
        remote_side=[id],
        back_populates="children",
        lazy="selectin",
    )

    children: Mapped[List["ChartOfAccount"]] = relationship(
        "ChartOfAccount",
        back_populates="parent",
        cascade="all, delete-orphan",
        passive_deletes=True,
        lazy="selectin",
    )

    # ------------------------------------------------------------------
    # Audit Fields
    # ------------------------------------------------------------------

    created_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=datetime.utcnow,
        nullable=False,
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=datetime.utcnow,
        onupdate=datetime.utcnow,
        nullable=False,
    )

    # ------------------------------------------------------------------
    # Relationships
    # ------------------------------------------------------------------

    ledger_entries = relationship(
        "GeneralLedgerEntry",
        back_populates="account",
        lazy="selectin",
    )

    journal_lines = relationship(
        "JournalLine",
        back_populates="account",
        lazy="selectin",
    )

    event_mapping_lines = relationship(
        "AccountingEventMappingLine",
        back_populates="account",
        lazy="selectin",
    )

    payment_mode_mappings = relationship(
        "PaymentMode",
        back_populates="ledger_account",
        lazy="selectin",
    )

    # ------------------------------------------------------------------
    # Helpers
    # ------------------------------------------------------------------

    def to_dict(
        self,
        include_children: bool = False,
    ) -> Dict[str, Any]:

        result = {
            "id": self.id,
            "code": self.code,
            "name": self.name,
            "description": self.description,
            "account_type": self.account_type,
            "normal_balance": self.normal_balance,
            "currency": self.currency,
            "allow_posting": self.allow_posting,
            "is_group": self.is_group,
            "is_locked": self.is_locked,
            "system_account": self.system_account,
            "is_active": self.is_active,
            "is_default_control": self.is_default_control,
            "parent_id": self.parent_id,
            "created_at": (
                self.created_at.isoformat()
                if self.created_at
                else None
            ),
            "updated_at": (
                self.updated_at.isoformat()
                if self.updated_at
                else None
            ),
        }

        if include_children:
            result["children"] = [
                child.to_dict(False)
                for child in self.children
            ]

        return result

    def __repr__(self) -> str:
        return (
            f"<ChartOfAccount("
            f"id={self.id}, "
            f"code='{self.code}', "
            f"name='{self.name}')>"
        )