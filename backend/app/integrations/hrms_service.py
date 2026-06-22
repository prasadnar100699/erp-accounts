"""
HRMS Integration Service
Handles syncing expense claims from HRMS service to local database
"""
import httpx
from typing import List, Optional
from datetime import datetime
from decimal import Decimal
from sqlalchemy.orm import Session
from app.models.expenses.expense_claim import ExpenseClaim
from app.core.config import settings
from app.core.logging import logger


class HRMSExpenseClaimSyncError(Exception):
    """Exception raised when syncing expense claims from HRMS fails"""
    pass


class HRMSIntegrationService:
    """Service to integrate with HRMS system for expense claims"""
    
    def __init__(self):
        self.base_url = settings.HRMS_EXPENSECLAIMS_SERVICE_URL
        self.timeout = 30
    
    async def fetch_new_claims(self, db: Session, sync_from_date: Optional[datetime] = None) -> List[dict]:
        """
        Fetch new expense claims from HRMS service and sync to database
        
        Args:
            db: Database session
            sync_from_date: Only sync claims from this date onwards
            
        Returns:
            List of synced expense claims
            
        Raises:
            HRMSExpenseClaimSyncError: If sync fails
        """
        if not self.base_url:
            raise HRMSExpenseClaimSyncError("HRMS_EXPENSECLAIMS_SERVICE_URL not configured")
        
        try:
            logger.info(f"Starting expense claims sync from HRMS: {self.base_url}")
            
            # Prepare request parameters
            params = {}
            if sync_from_date:
                params["from_date"] = sync_from_date.isoformat()
            else:
                # By default, fetch claims from last 30 days
                from datetime import timedelta
                from_date = datetime.utcnow() - timedelta(days=30)
                params["from_date"] = from_date.isoformat()
            
            # Fetch from HRMS service
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                response = await client.get(
                    f"{self.base_url}/claims",
                    params=params,
                    headers={"Accept": "application/json"}
                )
                response.raise_for_status()
                data = response.json()
            
            claims_data = data.get("data", []) if isinstance(data, dict) else data
            logger.info(f"Received {len(claims_data)} expense claims from HRMS")
            
            # Sync claims to database
            synced_claims = []
            for claim_data in claims_data:
                try:
                    synced_claim = self._sync_claim_to_db(db, claim_data)
                    synced_claims.append(synced_claim)
                except Exception as e:
                    logger.warning(f"Failed to sync claim {claim_data.get('id')}: {str(e)}")
                    continue
            
            db.commit()
            logger.info(f"Successfully synced {len(synced_claims)} expense claims to database")
            return synced_claims
            
        except httpx.HTTPError as e:
            logger.error(f"HTTP error while syncing expense claims: {str(e)}")
            raise HRMSExpenseClaimSyncError(f"Failed to fetch claims from HRMS: {str(e)}")
        except Exception as e:
            logger.error(f"Unexpected error during expense claims sync: {str(e)}")
            raise HRMSExpenseClaimSyncError(f"Unexpected error during sync: {str(e)}")
    
    def _sync_claim_to_db(self, db: Session, claim_data: dict) -> ExpenseClaim:
        """
        Sync a single claim from HRMS data to database
        Updates existing claims or creates new ones
        """
        hrms_claim_id = str(claim_data.get("id", ""))
        if not hrms_claim_id:
            raise ValueError("Missing HRMS claim ID")
        
        # Check if claim already exists
        existing_claim = db.query(ExpenseClaim).filter_by(hrms_claim_id=hrms_claim_id).first()
        
        # Parse dates
        try:
            claim_date = datetime.fromisoformat(claim_data.get("claim_date")).date()
            submitted_date = datetime.fromisoformat(claim_data.get("submitted_date")).date()
        except (ValueError, TypeError):
            raise ValueError("Invalid date format in claim data")
        
        # Parse amount
        try:
            amount = Decimal(str(claim_data.get("amount", 0)))
        except:
            amount = Decimal("0.00")
        
        if existing_claim:
            # Update existing claim
            existing_claim.status = claim_data.get("status", existing_claim.status)
            existing_claim.amount = amount
            existing_claim.employee_name = claim_data.get("employee_name", existing_claim.employee_name)
            existing_claim.employee_email = claim_data.get("employee_email", existing_claim.employee_email)
            existing_claim.category = claim_data.get("category", existing_claim.category)
            existing_claim.claim_description = claim_data.get("description")
            existing_claim.updated_at = datetime.utcnow()
            existing_claim.synced_from_hrms_at = datetime.utcnow()
            claim = existing_claim
        else:
            # Create new claim
            claim = ExpenseClaim(
                hrms_claim_id=hrms_claim_id,
                employee_id=str(claim_data.get("employee_id", "")),
                employee_name=claim_data.get("employee_name", ""),
                employee_email=claim_data.get("employee_email"),
                department=claim_data.get("department"),
                claim_date=claim_date,
                submitted_date=submitted_date,
                claim_description=claim_data.get("description"),
                amount=amount,
                currency=claim_data.get("currency", "INR"),
                category=claim_data.get("category", "Other"),
                status=claim_data.get("status", "Submitted"),
                cost_center=claim_data.get("cost_center"),
                synced_from_hrms_at=datetime.utcnow(),
            )
            db.add(claim)
        
        db.flush()
        return claim
    
    async def get_synced_claims(
        self,
        db: Session,
        employee_id: Optional[str] = None,
        status: Optional[str] = None,
        category: Optional[str] = None,
        skip: int = 0,
        limit: int = 50
    ) -> tuple[List[ExpenseClaim], int]:
        """
        Get synced expense claims from database with optional filters
        
        Returns:
            Tuple of (claims list, total count)
        """
        query = db.query(ExpenseClaim)
        
        if employee_id:
            query = query.filter(ExpenseClaim.employee_id == employee_id)
        if status:
            query = query.filter(ExpenseClaim.status == status)
        if category:
            query = query.filter(ExpenseClaim.category == category)
        
        # Get total count
        total = query.count()
        
        # Apply pagination
        claims = query.order_by(ExpenseClaim.submitted_date.desc()).offset(skip).limit(limit).all()
        
        return claims, total
    
    def get_claim_statistics(self, db: Session) -> dict:
        """Get statistics about synced expense claims"""
        from sqlalchemy import func
        
        total_claims = db.query(ExpenseClaim).count()
        total_amount = db.query(func.sum(ExpenseClaim.amount)).scalar() or Decimal("0")
        
        # Count by status
        status_counts = {}
        statuses = db.query(ExpenseClaim.status, func.count(ExpenseClaim.id)).group_by(ExpenseClaim.status).all()
        for status, count in statuses:
            status_counts[status] = count
        
        # Count by category
        category_counts = {}
        categories = db.query(ExpenseClaim.category, func.count(ExpenseClaim.id)).group_by(ExpenseClaim.category).all()
        for category, count in categories:
            category_counts[category] = count
        
        return {
            "total_claims": total_claims,
            "total_amount": float(total_amount),
            "by_status": status_counts,
            "by_category": category_counts,
        }


# Create singleton instance
hrms_service = HRMSIntegrationService()
