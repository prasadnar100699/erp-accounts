# backend/app/core/ap_validators.py
"""
AP Payment Status Validation Module

This module provides enterprise-grade validation for the payment_waiting_list
to ensure payment_status integrity and prevent accounting errors.

CRITICAL DESIGN PRINCIPLE:
    payment_status MUST NEVER be NULL or empty.
    Backend is the sole authority for payment readiness.
    All writes to payment_waiting_list must be validated.

ACCOUNTING RATIONALE:
    In accounting systems, explicit state transitions prevent:
    - Duplicate payments
    - Missed payments  
    - Orphaned records
    - Reconciliation discrepancies
    - Compliance violations
"""

from sqlalchemy.orm import Session
from sqlalchemy import text
from typing import Optional, Tuple
from datetime import datetime


# Allowed payment status values
VALID_PAYMENT_STATUSES = {
    'FETCHED',              # Invoice fetched, initial state
    'READY_FOR_PAYMENT',    # Ready for payment processing (default)
    'PAYMENT_CREATED',      # Payment initiation started
    'BANK_SLIP_GENERATED',  # Bank slip/wire instruction created
    'AWAITING_SWIFT',       # Waiting for SWIFT transmission
    'PAYMENT_SUCCESS',      # Payment executed successfully
    'PAYMENT_FAILED',       # Payment failed, needs retry
    'ON_HOLD',              # Temporarily blocked
}


class PaymentStatusValidator:
    """
    Validator for payment_status field integrity.
    
    This class ensures that all payment_waiting_list records have valid,
    non-NULL payment_status values at all times.
    """

    @staticmethod
    def validate_payment_status(status: Optional[str]) -> Tuple[bool, Optional[str]]:
        """
        Validate a payment_status value.
        
        Args:
            status: The payment status value to validate
            
        Returns:
            Tuple[bool, Optional[str]]: (is_valid, error_message)
            - is_valid: True if status is valid, False otherwise
            - error_message: Descriptive error message if invalid, None if valid
            
        Raises:
            None. Returns error tuple instead.
        """
        if status is None or status == '':
            return False, (
                "CRITICAL: payment_status MUST NOT be NULL or empty. "
                "Backend must explicitly set payment_status before saving invoice. "
                f"Valid values: {', '.join(VALID_PAYMENT_STATUSES)}"
            )
        
        if status not in VALID_PAYMENT_STATUSES:
            return False, (
                f"CRITICAL: Invalid payment_status '{status}'. "
                f"Must be one of: {', '.join(VALID_PAYMENT_STATUSES)}. "
                "Backend owns payment state transitions."
            )
        
        return True, None

    @staticmethod
    def validate_before_insert(
        db: Session,
        supplier_key: int,
        invoice_number: str,
        payment_status: Optional[str] = None
    ) -> Tuple[bool, Optional[str]]:
        """
        Validate all required fields before inserting a new invoice.
        
        CRITICAL RULE:
            Every new invoice MUST have payment_status explicitly set
            to either FETCHED or READY_FOR_PAYMENT.
        
        Args:
            db: Database session
            supplier_key: Supplier identifier
            invoice_number: Invoice number
            payment_status: Payment status (if not provided, defaults to READY_FOR_PAYMENT)
            
        Returns:
            Tuple[bool, Optional[str]]: (is_valid, error_message)
        """
        # Use default if not provided
        status = payment_status or 'READY_FOR_PAYMENT'
        
        # Validate payment_status
        is_valid, error_msg = PaymentStatusValidator.validate_payment_status(status)
        if not is_valid:
            return False, f"PRE-INSERT VALIDATION FAILED: {error_msg}"
        
        # Check for duplicate invoice
        try:
            result = db.execute(
                text("""
                    SELECT COUNT(*) as cnt FROM payment_waiting_list
                    WHERE supplier_key = :sk 
                      AND invoice_number = :inv 
                      AND deleted = 0
                """),
                {'sk': supplier_key, 'inv': invoice_number}
            )
            count = result.scalar() or 0
            
            if count > 0:
                return False, f"Invoice {invoice_number} already exists for this supplier"
        except Exception as e:
            return False, f"Database check failed: {str(e)}"
        
        return True, None

    @staticmethod
    def validate_before_update(
        db: Session,
        payment_waiting_id: int,
        new_status: str
    ) -> Tuple[bool, Optional[str]]:
        """
        Validate state transition before updating payment_status.
        
        ACCOUNTING RULES:
        - FETCHED can transition to: READY_FOR_PAYMENT, PAYMENT_FAILED
        - READY_FOR_PAYMENT can transition to: PAYMENT_CREATED
        - PAYMENT_CREATED can transition to: BANK_SLIP_GENERATED, PAYMENT_FAILED
        - BANK_SLIP_GENERATED can transition to: AWAITING_SWIFT, PAYMENT_FAILED
        - AWAITING_SWIFT can transition to: PAYMENT_SUCCESS, PAYMENT_FAILED
        - PAYMENT_FAILED can transition to: READY_FOR_PAYMENT, ON_HOLD
        - ON_HOLD can transition to: READY_FOR_PAYMENT
        - PAYMENT_SUCCESS cannot transition (terminal state)
        
        Args:
            db: Database session
            payment_waiting_id: Invoice ID
            new_status: Target payment status
            
        Returns:
            Tuple[bool, Optional[str]]: (is_valid, error_message)
        """
        # Validate new status format
        is_valid, error_msg = PaymentStatusValidator.validate_payment_status(new_status)
        if not is_valid:
            return False, f"PRE-UPDATE VALIDATION FAILED: {error_msg}"
        
        # Get current status
        try:
            result = db.execute(
                text("""
                    SELECT payment_status FROM payment_waiting_list
                    WHERE payment_waiting_id = :pid AND deleted = 0
                """),
                {'pid': payment_waiting_id}
            )
            current_state = result.scalar()
            
            if current_state is None:
                return False, f"Invoice {payment_waiting_id} not found or already deleted"
            
            # Define valid state transitions
            valid_transitions = {
                'FETCHED': {'READY_FOR_PAYMENT', 'PAYMENT_FAILED'},
                'READY_FOR_PAYMENT': {'PAYMENT_CREATED', 'PAYMENT_FAILED'},
                'PAYMENT_CREATED': {'BANK_SLIP_GENERATED', 'PAYMENT_FAILED'},
                'BANK_SLIP_GENERATED': {'AWAITING_SWIFT', 'PAYMENT_FAILED'},
                'AWAITING_SWIFT': {'PAYMENT_SUCCESS', 'PAYMENT_FAILED'},
                'PAYMENT_FAILED': {'READY_FOR_PAYMENT', 'ON_HOLD'},
                'ON_HOLD': {'READY_FOR_PAYMENT'},
                'PAYMENT_SUCCESS': set(),  # Terminal state
            }
            
            # Check if transition is allowed
            allowed_target_states = valid_transitions.get(current_state, set())
            
            if new_status not in allowed_target_states:
                return False, (
                    f"ACCOUNTING ERROR: Invalid state transition. "
                    f"Cannot transition from '{current_state}' to '{new_status}'. "
                    f"Allowed transitions: {', '.join(allowed_target_states) if allowed_target_states else 'NONE (terminal state)'}"
                )
            
            return True, None
            
        except Exception as e:
            return False, f"Validation check failed: {str(e)}"

    @staticmethod
    def audit_status_change(
        db: Session,
        payment_waiting_id: int,
        old_status: str,
        new_status: str,
        user_id: Optional[int] = None,
        reason: Optional[str] = None
    ) -> bool:
        """
        Log a payment_status change for audit trail.
        
        CRITICAL: All payment_status changes must be audited for compliance.
        
        Args:
            db: Database session
            payment_waiting_id: Invoice ID
            old_status: Previous status
            new_status: New status
            user_id: User making the change
            reason: Reason for change
            
        Returns:
            bool: True if logged successfully, False otherwise
        """
        try:
            # This would integrate with your audit logging system
            # For now, we provide the structure for implementation
            audit_log = {
                'entity_type': 'payment_waiting_list',
                'entity_id': payment_waiting_id,
                'action': 'payment_status_change',
                'old_value': {'payment_status': old_status},
                'new_value': {'payment_status': new_status},
                'user_id': user_id,
                'timestamp': datetime.utcnow(),
                'change_reason': reason
            }
            
            # TODO: Implement audit logging
            # db.add(AuditLog(**audit_log))
            # db.flush()
            
            return True
        except Exception as e:
            print(f"ERROR: Failed to audit payment_status change: {str(e)}")
            return False
