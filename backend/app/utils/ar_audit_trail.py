"""
AR Audit Trail Utility - Immutable audit logging for compliance.

Every action is logged for:
- Regulatory compliance (tax, financial audits)
- Forensic investigation
- Fraud prevention
- Accountability tracking
"""

import json
from sqlalchemy.orm import Session
from datetime import datetime
from typing import Any, Optional, Dict
from app.models.ar.ar_receipt import ARAuditLog
import logging

logger = logging.getLogger(__name__)


class ARAuditTrail:
    """
    Centralized audit logging for all AR operations.
    
    Rules:
    - Every write is logged (immutable)
    - No deletion of audit logs
    - Timestamp is server-generated (tamper-proof)
    - User identity is mandatory
    """
    
    def __init__(self, db: Session):
        self.db = db
    
    def log_receipt_created(
        self,
        receipt_id: int,
        receipt_data: Dict[str, Any],
        created_by: str,
        ip_address: Optional[str] = None,
        session_id: Optional[str] = None
    ) -> ARAuditLog:
        """
        Log receipt creation.
        
        Args:
            receipt_id: ID of created receipt
            receipt_data: Receipt details
            created_by: User who created
            ip_address: IP for security tracking
            session_id: Session ID
        
        Returns:
            ARAuditLog entry
        """
        return self._create_log(
            receipt_id=receipt_id,
            action="RECEIPT_CREATED",
            entity_type="RECEIPT",
            entity_id=receipt_id,
            old_value=None,
            new_value=json.dumps(self._serialize(receipt_data), default=str),
            change_description=f"Receipt created from invoice {receipt_data.get('invoice_no')}",
            performed_by=created_by,
            ip_address=ip_address,
            session_id=session_id
        )
    
    def log_receipt_confirmed(
        self,
        receipt_id: int,
        receipt_no: str,
        invoice_no: str,
        confirmed_by: str,
        proof_file_path: Optional[str] = None,
        ip_address: Optional[str] = None,
        session_id: Optional[str] = None
    ) -> ARAuditLog:
        """
        Log receipt confirmation (critical action for GL posting).
        
        Args:
            receipt_id: ID of receipt
            receipt_no: Receipt number
            invoice_no: Invoice number
            confirmed_by: Accountant who confirmed
            proof_file_path: Path to proof
            ip_address: IP for security
            session_id: Session ID
        
        Returns:
            ARAuditLog entry
        """
        old_state = {
            "receipt_status": "RECEIPT_CREATED",
            "snapshot_locked": False,
            "gl_journal_entry_id": None
        }
        
        new_state = {
            "receipt_status": "RECEIPT_CONFIRMED",
            "snapshot_locked": True,
            "proof_file": proof_file_path,
            "confirmed_at": datetime.utcnow().isoformat()
        }
        
        return self._create_log(
            receipt_id=receipt_id,
            action="RECEIPT_CONFIRMED",
            entity_type="RECEIPT",
            entity_id=receipt_id,
            old_value=json.dumps(old_state),
            new_value=json.dumps(new_state),
            change_description=f"Receipt {receipt_no} confirmed for invoice {invoice_no} - GL entry posted",
            performed_by=confirmed_by,
            ip_address=ip_address,
            session_id=session_id
        )
    
    def log_receipt_reversed(
        self,
        receipt_id: int,
        receipt_no: str,
        reversal_reason: str,
        reversed_by: str,
        gl_reversal_entry_id: Optional[int] = None,
        ip_address: Optional[str] = None,
        session_id: Optional[str] = None
    ) -> ARAuditLog:
        """
        Log receipt reversal (critical action - GL reversal posting).
        
        Args:
            receipt_id: ID of receipt
            receipt_no: Receipt number
            reversal_reason: Why is it reversed
            reversed_by: User who reversed
            gl_reversal_entry_id: GL entry ID for reversal
            ip_address: IP for security
            session_id: Session ID
        
        Returns:
            ARAuditLog entry
        """
        old_state = {
            "receipt_status": "RECEIPT_CONFIRMED",
            "snapshot_locked": True,
            "gl_journal_entry_id": "EXISTS"
        }
        
        new_state = {
            "receipt_status": "RECEIPT_REVERSED",
            "snapshot_locked": True,
            "reversal_reason": reversal_reason,
            "gl_reversal_entry_id": gl_reversal_entry_id,
            "reversed_at": datetime.utcnow().isoformat()
        }
        
        return self._create_log(
            receipt_id=receipt_id,
            action="RECEIPT_REVERSED",
            entity_type="RECEIPT",
            entity_id=receipt_id,
            old_value=json.dumps(old_state),
            new_value=json.dumps(new_state),
            change_description=f"Receipt {receipt_no} reversed - Reason: {reversal_reason}",
            performed_by=reversed_by,
            gl_entry_id=gl_reversal_entry_id,
            ip_address=ip_address,
            session_id=session_id
        )
    
    def log_gl_posted(
        self,
        receipt_id: int,
        gl_journal_entry_id: int,
        dr_account: str,
        cr_account: str,
        amount: str,
        posted_by: str,
        ip_address: Optional[str] = None
    ) -> ARAuditLog:
        """
        Log GL posting (financial transaction).
        
        Args:
            receipt_id: Receipt ID
            gl_journal_entry_id: GL entry ID
            dr_account: Debit account
            cr_account: Credit account
            amount: Amount posted
            posted_by: User who posted
            ip_address: IP for security
        
        Returns:
            ARAuditLog entry
        """
        gl_details = {
            "dr_account": dr_account,
            "cr_account": cr_account,
            "amount": amount,
            "gl_entry_id": gl_journal_entry_id
        }
        
        return self._create_log(
            receipt_id=receipt_id,
            action="GL_POSTED",
            entity_type="GL_POSTING",
            entity_id=gl_journal_entry_id,
            old_value=None,
            new_value=json.dumps(gl_details),
            change_description=f"GL entry {gl_journal_entry_id}: Dr {dr_account} / Cr {cr_account} - {amount}",
            performed_by=posted_by,
            gl_entry_id=gl_journal_entry_id,
            ip_address=ip_address
        )
    
    def log_proof_uploaded(
        self,
        receipt_id: int,
        file_path: str,
        file_size: int,
        uploaded_by: str,
        ip_address: Optional[str] = None
    ) -> ARAuditLog:
        """
        Log proof file upload.
        
        Args:
            receipt_id: Receipt ID
            file_path: Path to uploaded file
            file_size: File size in bytes
            uploaded_by: User who uploaded
            ip_address: IP for security
        
        Returns:
            ARAuditLog entry
        """
        proof_details = {
            "file_path": file_path,
            "file_size": file_size,
            "uploaded_at": datetime.utcnow().isoformat()
        }
        
        return self._create_log(
            receipt_id=receipt_id,
            action="PROOF_UPLOADED",
            entity_type="RECEIPT_PROOF",
            entity_id=receipt_id,
            old_value=None,
            new_value=json.dumps(proof_details),
            change_description=f"Proof file uploaded: {file_path}",
            performed_by=uploaded_by,
            ip_address=ip_address
        )
    
    def log_invoice_adjustment(
        self,
        receipt_id: int,
        invoice_id: int,
        old_outstanding: str,
        new_outstanding: str,
        receipt_amount: str,
        adjusted_by: str,
        ip_address: Optional[str] = None
    ) -> ARAuditLog:
        """
        Log invoice adjustment from receipt.
        
        Args:
            receipt_id: Receipt ID
            invoice_id: Invoice ID
            old_outstanding: Previous outstanding amount
            new_outstanding: New outstanding amount
            receipt_amount: Receipt amount
            adjusted_by: User who adjusted
            ip_address: IP for security
        
        Returns:
            ARAuditLog entry
        """
        old_state = {"outstanding": old_outstanding}
        new_state = {"outstanding": new_outstanding, "receipt_against": receipt_id}
        
        return self._create_log(
            receipt_id=receipt_id,
            action="INVOICE_ADJUSTED",
            entity_type="INVOICE_ADJUSTMENT",
            entity_id=invoice_id,
            old_value=json.dumps(old_state),
            new_value=json.dumps(new_state),
            change_description=f"Invoice adjusted by receipt {receipt_id} - Amount: {receipt_amount}",
            performed_by=adjusted_by,
            ip_address=ip_address
        )
    
    def get_receipt_audit_trail(self, receipt_id: int, limit: int = 100) -> list[ARAuditLog]:
        """
        Get complete audit trail for a receipt.
        
        Args:
            receipt_id: Receipt ID
            limit: Max entries to return
        
        Returns:
            List of audit log entries (ordered by timestamp DESC)
        """
        return (
            self.db.query(ARAuditLog)
            .filter(ARAuditLog.receipt_id == receipt_id)
            .order_by(ARAuditLog.performed_at.desc())
            .limit(limit)
            .all()
        )
    
    def get_user_activity(
        self,
        performed_by: str,
        action_filter: Optional[str] = None,
        limit: int = 100
    ) -> list[ARAuditLog]:
        """
        Get activity log for a user (for accountability).
        
        Args:
            performed_by: Username
            action_filter: Optional action filter
            limit: Max entries
        
        Returns:
            List of audit entries
        """
        query = self.db.query(ARAuditLog).filter(
            ARAuditLog.performed_by == performed_by
        )
        
        if action_filter:
            query = query.filter(ARAuditLog.action == action_filter)
        
        return query.order_by(ARAuditLog.performed_at.desc()).limit(limit).all()
    
    def get_date_range_logs(
        self,
        from_date: datetime,
        to_date: datetime,
        action_filter: Optional[str] = None,
        limit: int = 1000
    ) -> list[ARAuditLog]:
        """
        Get audit logs for a date range (for compliance reporting).
        
        Args:
            from_date: Start date
            to_date: End date
            action_filter: Optional action filter
            limit: Max entries
        
        Returns:
            List of audit entries
        """
        query = self.db.query(ARAuditLog).filter(
            ARAuditLog.performed_at >= from_date,
            ARAuditLog.performed_at <= to_date
        )
        
        if action_filter:
            query = query.filter(ARAuditLog.action == action_filter)
        
        return query.order_by(ARAuditLog.performed_at.desc()).limit(limit).all()
    
    # Private helper methods
    
    def _create_log(
        self,
        action: str,
        entity_type: str,
        entity_id: int,
        performed_by: str,
        receipt_id: Optional[int] = None,
        old_value: Optional[str] = None,
        new_value: Optional[str] = None,
        change_description: Optional[str] = None,
        gl_entry_id: Optional[int] = None,
        ip_address: Optional[str] = None,
        session_id: Optional[str] = None
    ) -> ARAuditLog:
        """
        Create and persist audit log entry (internal).
        
        This method is protected and called only by public logging methods.
        Server-generated timestamp prevents tampering.
        """
        try:
            log_entry = ARAuditLog(
                receipt_id=receipt_id,
                action=action,
                entity_type=entity_type,
                entity_id=entity_id,
                old_value=old_value,
                new_value=new_value,
                change_description=change_description,
                performed_by=performed_by,
                gl_entry_id=gl_entry_id,
                ip_address=ip_address,
                session_id=session_id
            )
            
            self.db.add(log_entry)
            self.db.flush()  # Generate ID without commit
            
            logger.info(
                f"Audit logged: {action} by {performed_by} on {entity_type}#{entity_id}"
            )
            
            return log_entry
        
        except Exception as e:
            logger.error(f"Failed to create audit log: {str(e)}", exc_info=True)
            # Re-raise to prevent silent failures
            raise
    
    def _serialize(self, obj: Any) -> Any:
        """Convert objects to JSON-serializable format."""
        if hasattr(obj, '__dict__'):
            return {k: v for k, v in obj.__dict__.items() if not k.startswith('_')}
        elif isinstance(obj, (list, tuple)):
            return [self._serialize(item) for item in obj]
        elif isinstance(obj, dict):
            return {k: self._serialize(v) for k, v in obj.items()}
        else:
            return obj
