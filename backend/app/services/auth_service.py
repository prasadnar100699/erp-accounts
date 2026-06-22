# app/services/auth_service.py
from sqlalchemy.orm import Session
from fastapi import HTTPException, status

from app.models.auth.user import User
from app.core.security import verify_password, create_access_token, get_password_hash
from app.schemas.auth import LoginRequest

class AuthService:
    def __init__(self, db: Session):
        self.db = db

    def authenticate_user(self, login: LoginRequest):
        user = self.db.query(User).filter(User.username == login.username).first()
        if not user or not verify_password(login.password, user.hashed_password):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Incorrect username or password"
            )
        if not user.is_active:
            raise HTTPException(status_code=403, detail="Your account is deactivated")

        # Optional: Prevent multiple logins
        # if user.is_login:
        #     raise HTTPException(status_code=403, detail="You are already logged in")

        # Update login status
        user.is_login = True
        self.db.commit()

        access_token = create_access_token(data={"sub": user.username})
        return access_token, user

    def logout_user(self, user: User):
        user.is_login = False
        self.db.commit()