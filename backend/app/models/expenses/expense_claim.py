# backend/app/models/expenses/expense_claim.py
"""Expense Claim Model - represents employee expense claims from HRMS"""
from sqlalchemy import Column, Integer, Date, Numeric, String, ForeignKey, Enum, Text, DateTime
from datetime import datetime
import enum
from app.db.base import Base


class ExpenseClaimStatus(str, enum.Enum):
    """Status of an expense claim"""
    DRAFT = "Draft"
    SUBMITTED = "Submitted"
    APPROVED = "Approved"
    REJECTED = "Rejected"
    PAID = "Paid"
    CANCELLED = "Cancelled"


class ExpenseCategory(str, enum.Enum):
    """Categories of expenses"""
    TRAVEL = "Travel"
    MEALS = "Meals"
    ACCOMMODATION = "Accommodation"
    SOFTWARE = "Software"
    LOGISTICS = "Logistics"
    OFFICE_SUPPLIES = "Office Supplies"
    UTILITIES = "Utilities"
    MAINTENANCE = "Maintenance"
    TRAINING = "Training"
    ENTERTAINMENT = "Entertainment"
    OTHER = "Other"


class ExpenseClaim(Base):
    """
    ExpenseClaim Model - stores employee expense claims synced from HRMS service
    and tracks their approval/payment status.
    """
    __tablename__ = "expense_claims"

    id = Column(Integer, primary_key=True, index=True)
    
    # External reference from HRMS service
    hrms_claim_id = Column(String(50), unique=True, nullable=False, index=True)  # External ID from HRMS
    
    # Employee information
    employee_id = Column(String(50), nullable=False, index=True)  # Employee ID from HRMS
    employee_name = Column(String(255), nullable=False)
    employee_email = Column(String(255), nullable=True)
    department = Column(String(255), nullable=True)
    
    # Claim details
    claim_date = Column(Date, nullable=False)  # When the expense was incurred
    submitted_date = Column(Date, nullable=False)  # When claim was submitted
    claim_description = Column(Text, nullable=True)
    
    # Amount information
    amount = Column(Numeric(15, 2), nullable=False)
    currency = Column(String(3), nullable=False, default="INR")
    
    # Category and status
    category = Column(String(50), nullable=False)  # Travel, Meals, etc.
    status = Column(String(20), nullable=False, default="Draft")  # Draft, Submitted, Approved, Paid, etc.
    
    # GL Account mapping (optional - for direct posting)
    account_id = Column(Integer, ForeignKey("chart_of_accounts.id"), nullable=True)
    cost_center = Column(String(100), nullable=True)
    
    # Approval tracking
    approved_by = Column(String(255), nullable=True)
    approved_date = Column(Date, nullable=True)
    rejection_reason = Column(Text, nullable=True)
    
    # Payment tracking
    paid_date = Column(Date, nullable=True)
    reference_number = Column(String(100), nullable=True)  # Payment reference or JE number
    
    # Audit fields
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)
    synced_from_hrms_at = Column(DateTime, nullable=True)  # When synced from HRMS
    
    def __repr__(self):
        return f"<ExpenseClaim(id={self.id}, hrms_claim_id={self.hrms_claim_id}, employee={self.employee_name}, amount={self.amount}, status={self.status})>"
