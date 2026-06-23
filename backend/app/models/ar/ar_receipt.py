# backend/app/models/ar/ar_receipt.py
"""
AR Receipt Model - Core immutable receipt tracker for Tally Prime-style AR.

Rules:
- Receipts cannot be edited after confirmation
- Snapshot data is locked to prevent disputes
- Every receipt is auditable with full audit trail
- Receipts adjust invoices (not vice versa)
"""

from sqlalchemy import (
    Column, BigInteger, String, Date, DateTime, Numeric,
    ForeignKey, Enum as SQLEnum, Boolean, Text, text, Index, Integer
)
from enum import Enum
from app.db.base import Base

@property
def requires_clearance(self) -> bool:
    return self.receipt_mode in ("CHEQUE", "DD")
    
class ReceiptStatus(str, Enum):
    """Receipt status lifecycle - derived, not manually edited."""
    RECEIPT_CREATED = "RECEIPT_CREATED"      # Initial state, not yet confirmed
    RECEIPT_CONFIRMED = "RECEIPT_CONFIRMED"  # Accountant confirmed, GL posted
    RECEIPT_REVERSED = "RECEIPT_REVERSED"    # Reversal GL entry posted


class ReceiptMode(str, Enum):
    """Receipt payment modes – must match frontend values exactly"""
    CASH         = "CASH"
    BANK_TRANSFER = "BANK_TRANSFER"   
    UPI          = "UPI"
    CHEQUE       = "CHEQUE"
    DD           = "DD"


class PaymentModeGroup:
    """Groups of receipt modes for workflow classification"""
    # Modes that auto-confirm and post immediately (no approval needed)
    AUTO_CONFIRM = {"CASH"}
    
    # Modes that require approval before GL posting (e.g., CHEQUE clearance, verification)
    PENDING_APPROVAL = {"CHEQUE", "DD", "UPI", "BANK_TRANSFER", "NEFT", "RTGS", "IMPS"}


class ARReceipt(Base):
    """
    Core AR Receipt Table.
    
    Immutable record of payments received against sales invoices.
    One receipt can pay part or full invoice.
    Multiple receipts per invoice allowed.
    """
    
    __tablename__ = "ar_receipts"
    
    # Primary Key
    receipt_id = Column(BigInteger, primary_key=True, autoincrement=True, index=True)
    
    # Invoice Reference (immutable snapshot) - Made nullable to support multi-invoice and on-account/advance receipts
    source_invoice_id = Column(BigInteger, nullable=True, index=True)  # From salesdb.sales_head.sales_inv_id
    invoice_no = Column(String(50), nullable=True, index=True)         # Snapshot of sales_inv_no
    invoice_date = Column(Date, nullable=True)                         # Snapshot of invoice_date
    
    # Client Reference
    client_id = Column(BigInteger, nullable=False, index=True)          # From salesdb.client_master.client_id
    
    # Company Reference
    company_key = Column(String(50), nullable=False, index=True)
    
    # Receipt Core Fields
    receipt_date = Column(Date, nullable=False, index=True)
    receipt_no = Column(String(50), unique=True, nullable=False, index=True)  # Auto-generated
    
    # Amount Fields (must support partial payments)
    receipt_amount = Column(Numeric(15, 2), nullable=False)              # Actual receipt amount
    currency_code = Column(String(3), nullable=False, server_default="USD")
    exchange_rate = Column(Numeric(10, 6), nullable=False, server_default="1.000000")
    base_amount = Column(Numeric(15, 2), nullable=False)
    
    # Payment Mode
    receipt_mode = Column(SQLEnum(ReceiptMode), nullable=False)
    bank_id = Column(Integer, nullable=True)
    # Optional: agar bank name bhi save karna hai to
    bank_name = Column(String(255), nullable=True)
    bank_reference = Column(String(100), nullable=True)                  # Cheque no, RTGS ref, etc
    
    # Proof & Documentation
    proof_file_path = Column(String(500), nullable=True)                 # Upload path for bank slip/receipt
    
    # Status Tracking
    receipt_status = Column(
        SQLEnum(ReceiptStatus),
        nullable=False,
        server_default="RECEIPT_CREATED",
        index=True
    )
    
    # Immutability Control
    snapshot_locked = Column(Boolean, nullable=False, server_default="0")
    
    # GL Integration
    gl_journal_entry_id = Column(BigInteger, nullable=True)
    gl_reversal_entry_id = Column(BigInteger, nullable=True)
    
    # Fiscal Period Reference
    fiscal_period_id = Column(Integer, nullable=True, index=True, comment="FK to fiscal_periods.id")
    
    # Audit Trail
    created_by = Column(String(100), nullable=False)
    created_by_id = Column(BigInteger, nullable=True)
    created_at = Column(
        DateTime,
        server_default=text("CURRENT_TIMESTAMP"),
        nullable=False
    )
    
    confirmed_by = Column(String(100), nullable=True)
    confirmed_by_id = Column(BigInteger, nullable=True)
    confirmed_at = Column(DateTime, nullable=True)
    
    reversed_by = Column(String(100), nullable=True)
    reversed_by_id = Column(BigInteger, nullable=True)
    reversed_at = Column(DateTime, nullable=True)
    reversal_reason = Column(Text, nullable=True)
    
    # System timestamps
    updated_at = Column(
        DateTime,
        server_default=text("CURRENT_TIMESTAMP"),
        onupdate=text("CURRENT_TIMESTAMP"),
        nullable=False
    )
    
    # Added fields for deposit and remarks
    bank_account_id = Column(String(50), nullable=True)  # Deposit to COA code (string for flexibility)
    remarks = Column(Text, nullable=True)
    
    # Indexes for common queries
    __table_args__ = (
        Index('idx_receipt_invoice', source_invoice_id, receipt_status),
        Index('idx_receipt_date_status', receipt_date, receipt_status),
        Index('idx_receipt_client', client_id, receipt_status),
        {"mysql_engine": "InnoDB"},
    )


class ARAuditLog(Base):
    """
    Comprehensive audit trail for all AR operations.
    
    Immutable log of every action for compliance and audit.
    """
    
    __tablename__ = "ar_audit_logs"
    
    # Primary Key
    log_id = Column(BigInteger, primary_key=True, autoincrement=True, index=True)
    
    # Receipt Reference
    receipt_id = Column(
        BigInteger,
        ForeignKey("ar_receipts.receipt_id", ondelete="SET NULL"),
        nullable=True,
        index=True
    )
    
    # Operation Details
    action = Column(String(50), nullable=False, index=True)
    entity_type = Column(String(50), nullable=False)
    entity_id = Column(BigInteger, nullable=False)
    
    # Change Details
    old_value = Column(Text, nullable=True)
    new_value = Column(Text, nullable=True)
    change_description = Column(Text, nullable=True)
    
    # User & Timestamp
    performed_by = Column(String(100), nullable=False)
    performed_at = Column(
        DateTime,
        server_default=text("CURRENT_TIMESTAMP"),
        nullable=False,
        index=True
    )
    
    # IP and session info (for security)
    ip_address = Column(String(50), nullable=True)
    session_id = Column(String(100), nullable=True)
    
    # Reference to GL entry (if applicable)
    gl_entry_id = Column(BigInteger, nullable=True)
    
    # Fiscal Period Reference
    fiscal_period_id = Column(Integer, nullable=True, index=True, comment="FK to fiscal_periods.id")
    
    # Indexes for audit queries
    __table_args__ = (
        Index('idx_audit_receipt', receipt_id, performed_at),
        Index('idx_audit_date', performed_at, action),
        Index('idx_audit_user', performed_by, performed_at),
        {"mysql_engine": "InnoDB"},
    )