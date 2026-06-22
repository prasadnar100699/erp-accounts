# backend/app/models/ar/ar_receipt_payment_detail.py

from sqlalchemy import Column, BigInteger, String, Date, DateTime, ForeignKey, text, Enum, Text
from app.db.base import Base
from enum import Enum as PyEnum

class ClearanceStatus(str, PyEnum):
    PENDING    = "PENDING"
    CLEARED    = "CLEARED"
    BOUNCED    = "BOUNCED"
    CANCELLED  = "CANCELLED"

class ARReceiptPaymentDetail(Base):
    __tablename__ = "ar_receipt_payment_details"

    id = Column(BigInteger, primary_key=True, autoincrement=True)

    receipt_id = Column(
        BigInteger,
        ForeignKey("ar_receipts.receipt_id", ondelete="CASCADE"),
        nullable=False,
        unique=True,           # one detail per receipt
    )

    # Core classification
    payment_mode = Column(String(30), nullable=False)   # CASH, BANK_TRANSFER, UPI, CHEQUE, DD

    # Common for bank/UPI/cheque/DD
    bank_name   = Column(String(100), nullable=True)
    bank_branch = Column(String(100), nullable=True)
    bank_ifsc   = Column(String(20),  nullable=True)

    # Transaction / instrument identifiers
    transaction_id = Column(String(100), nullable=True)   # UTR / reference number
    upi_id         = Column(String(100), nullable=True)

    # Cheque specific
    cheque_number = Column(String(50), nullable=True)
    cheque_date   = Column(Date, nullable=True)

    # DD specific
    dd_number     = Column(String(50), nullable=True)
    dd_issue_date = Column(Date, nullable=True)

    # Clearance (mainly CHEQUE / DD)
    clearance_status = Column(
        Enum(ClearanceStatus),
        nullable=False,
        server_default="PENDING",          # ← no quotes
        native_enum=False                  # ← add this
    )

    clearance_date   = Column(Date, nullable=True)
    clearance_remarks = Column(Text, nullable=True)
    bounced_reason   = Column(Text, nullable=True)

    created_at = Column(DateTime, server_default=text("CURRENT_TIMESTAMP"), nullable=False)
    updated_at = Column(DateTime, server_default=text("CURRENT_TIMESTAMP"), onupdate=text("CURRENT_TIMESTAMP"), nullable=False)

    __table_args__ = (
        {"mysql_engine": "InnoDB"},
    )