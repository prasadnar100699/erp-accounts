# backend/app/api/deps.py
from app.core.security import get_current_user
from app.db.session import get_db as get_db_session
from app.db.user_db_session import UserSessionLocal
from typing import Generator, Annotated

from fastapi import Depends, HTTPException, status
from sqlalchemy.orm import Session

# ────────────────────────────────────────────────────────────────
# Database sessions
# ────────────────────────────────────────────────────────────────

# Main (accounts) database
from app.db.session import SessionLocal

def get_db() -> Generator[Session, None, None]:
    """
    Dependency that provides a sqlalchemy session for the main accounts database.
    The session is automatically closed after the request.
    """
    yield from get_db_session()


# User/service database (if separate)
def get_user_db() -> Generator[Session, None, None]:
    """
    Dependency that provides a sqlalchemy session for the user database/service.
    """
    db = UserSessionLocal()
    try:
        yield db
    finally:
        db.close()


# ────────────────────────────────────────────────────────────────
# Authentication & Authorization
# ────────────────────────────────────────────────────────────────

# If get_current_user already returns a user object/model/dict
# This dependency ensures the user is authenticated
# If get_current_user already returns a user object/model/dict
def get_current_active_user(
    current_user = Depends(get_current_user)
):
    """
    Returns the currently authenticated user.
    Raises 401 if no valid credentials are provided.
    """
    if not current_user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
            headers={"WWW-Authenticate": "Bearer"},
        )
    # Optional: check if user is active/disabled etc.
    # if current_user.disabled:
    #     raise HTTPException(status_code=400, detail="Inactive user")
    return current_user


# More strict version — only allows authorized (logged-in + active) users
def get_authorized_user(
    user = Depends(get_current_active_user)
):
    """
    Use this when an endpoint requires a logged-in user.
    Returns the user object.
    """
    return user


# Optional: role-based access control (RBAC) example
def get_current_user_with_role(required_role: str):
    """
    Factory dependency: requires specific role
    Usage: Depends(get_current_user_with_role("ACCOUNTANT"))
    """
    def dependency(user = Depends(get_current_active_user)):
        if required_role not in (user.roles or []):  # adjust according to your user model
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Role '{required_role}' required"
            )
        return user
    return dependency


# ────────────────────────────────────────────────────────────────
# Annotated shortcuts (FastAPI 0.95+ / Python 3.9+ style)
# ────────────────────────────────────────────────────────────────

# Recommended modern style — use these in your endpoints

DBSession = Annotated[Session, Depends(get_db)]
UserDBSession = Annotated[Session, Depends(get_user_db)]

CurrentUser = Annotated[dict, Depends(get_current_active_user)]           # or your User model
AuthorizedUser = Annotated[dict, Depends(get_authorized_user)]

# Example with role:
AccountantUser = Annotated[dict, Depends(get_current_user_with_role("ACCOUNTANT"))]