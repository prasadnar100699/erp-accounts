# app/core/security.py
from fastapi import Depends, HTTPException, status, Request
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from app.core.auth_client import auth_client
from app.core.logging import logger
from app.core.config import settings
from types import SimpleNamespace
from typing import List, Optional

security = HTTPBearer(auto_error=False)

async def get_current_user(request: Request, credentials: Optional[HTTPAuthorizationCredentials] = Depends(security)):
    """
    Get current user from token.
    In development mode, allows unauthenticated access with a mock user.
    """
    # In development mode, allow requests without a token
    if settings.ENV == "development" and not credentials:
        logger.warning("Development mode: allowing unauthenticated access")
        return SimpleNamespace(
            id=1,
            sub="dev_user",
            token="dev_token",
            roles=["ACCOUNTANT", "ADMIN"]
        )
    
    if not credentials:
        logger.error("Missing authentication credentials")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing authentication credentials",
            headers={"WWW-Authenticate": "Bearer"},
        )
    
    token = credentials.credentials
    logger.info("Validating token for request")

    if not auth_client.validate_token(token):
        logger.error("Token validation failed")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
            headers={"WWW-Authenticate": "Bearer"},
        )

    logger.info("Token validation successful")
    # Return a lightweight object with an `id` attribute so route handlers can use `current_user.id`.
    # In a real setup, replace this with the actual user lookup (e.g., call /me on auth service).
    # TODO: Integrate with user service to fetch real roles and user details
    return SimpleNamespace(
        id=1,
        sub="external_user",
        token=token,
        roles=["ACCOUNTANT"]  # Placeholder - will be fetched from user service
    )


def require_role(required_roles: List[str]):
    """
    Dependency factory for role-based authorization.
    
    Usage:
        @router.post("/payments/{id}/complete")
        def complete_payment(
            payment_id: int,
            current_user = Depends(require_role(["ACCOUNTANT"]))
        ):
            # current_user will only be allowed if they have one of the required roles
            pass
    """
    async def check_role(current_user = Depends(get_current_user)):
        user_roles = getattr(current_user, 'roles', [])
        if not any(role in required_roles for role in user_roles):
            logger.error(
                f"Authorization failed: user roles {user_roles} do not include required roles {required_roles}"
            )
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"This action requires one of the following roles: {', '.join(required_roles)}"
            )
        return current_user
    
    return check_role


def attach_fiscal_period_to_user(current_user, db, company_key: int):
    """
    Enhance current_user with fiscal_period_id for given company.
    
    This helper fetches the active fiscal period from company_fiscal_settings
    and attaches it to the user object. If no fiscal period is set for the company,
    fiscal_period_id will be None.
    
    Args:
        current_user: SimpleNamespace with user info
        db: Database session
        company_key: Company identifier
    
    Returns:
        Enhanced user object with fiscal_period_id attribute
    """
    from app.models.masters.company_fiscal_settings import CompanyFiscalSettings
    
    try:
        settings = db.query(CompanyFiscalSettings).filter(
            CompanyFiscalSettings.company_key == company_key
        ).first()
        
        fiscal_period_id = None
        if settings:
            fiscal_period_id = settings.current_fiscal_period_id
        
        # Attach fiscal_period_id to user object
        current_user.fiscal_period_id = fiscal_period_id
        current_user.company_key = company_key
        
        if fiscal_period_id:
            logger.debug(f"Attached fiscal_period_id={fiscal_period_id} to user (company={company_key})")
        else:
            logger.warning(f"No fiscal period set for company {company_key}")
        
        return current_user
        
    except Exception as e:
        logger.warning(f"Failed to attach fiscal period: {str(e)}")
        # Still return user, just without fiscal_period_id
        current_user.fiscal_period_id = None
        current_user.company_key = company_key
        return current_user


def get_current_user_with_company(company_key: int):
    """
    Factory function that returns a dependency for getting authenticated user with fiscal period.
    
    Usage in endpoints:
        @router.get("/ledger")
        def get_ledger(
            company_key: int = Query(...),
            db: Session = Depends(get_db),
            current_user = Depends(get_current_user_with_company(company_key))
        ):
            # current_user.fiscal_period_id is now available
            pass
    
    Args:
        company_key: Company identifier (should be passed as Query parameter in endpoint)
    
    Returns:
        Dependency function that returns current_user enriched with fiscal_period_id
    """
    async def get_user_with_fiscal_period(
        current_user = Depends(get_current_user),
        db = Depends(lambda: __import__('app.db.session', fromlist=['get_db']).get_db().__next__())
    ):
        return attach_fiscal_period_to_user(current_user, db, company_key)
    
    return get_user_with_fiscal_period