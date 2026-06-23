# app/schemas/ap/payment.py
from pydantic import BaseModel, Field
from typing import Optional
from decimal import Decimal
from datetime import datetime


class CompletePaymentRequest(BaseModel):
    """
    Request schema for completing a payment (Accountant confirmation).
    
    This endpoint is restricted to ACCOUNTANT role.
    """
    reference_no: str = Field(
        ...,
        min_length=1,
        max_length=255,
        description="Bank reference number (UTR / SWIFT / LC Ref)"
    )
    payment_date: Optional[str] = Field(
        default=None,
        description="Payment execution date (ISO format: YYYY-MM-DD)"
    )
    proof_file_path: str = Field(
        ...,
        min_length=1,
        max_length=500,
        description="Path to uploaded proof file (PDF/JPG/PNG)"
    )
    remarks: Optional[str] = Field(
        default=None,
        max_length=500,
        description="Optional remarks about the payment"
    )
    payment_rate: Optional[Decimal] = Field(
        default=None,
        ge=0,
        description="Exchange rate at the time of payment (for Realized FX calculation)"
    )

    class Config:
        json_schema_extra = {
            "example": {
                "reference_no": "UTR20240215ABC123456",
                "payment_date": "2024-02-15",
                "proof_file_path": "/uploads/proofs/payment_slip_2024_001.pdf",
                "remarks": "Payment executed successfully at bank",
                "payment_rate": 2985.50
            }
        }


class PaymentSummaryResponse(BaseModel):
    """Read-only payment summary for modal display."""
    id: int
    invoice_number: str
    supplier_name: str
    amount_need_to_pay: float
    currency: str
    bank_name: Optional[str] = None
    slip_path: Optional[str] = None
    payment_status: str

    class Config:
        from_attributes = True


class CompletePaymentResponse(BaseModel):
    """Response after successful payment completion."""
    success: bool
    payment_id: int
    status: str = Field(description="New payment status (PAYMENT_SUCCESS)")
    confirmed_at: Optional[str] = Field(description="Timestamp of confirmation (ISO format)")
    message: Optional[str] = None

    class Config:
        json_schema_extra = {
            "example": {
                "success": True,
                "payment_id": 42,
                "status": "PAYMENT_SUCCESS",
                "confirmed_at": "2024-02-15T14:30:00Z",
                "message": "Payment completed successfully with invoice state & FX update"
            }
        }