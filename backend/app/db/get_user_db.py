# backend/app/db/get_user_db.py
from app.db.user_db_session import UserSessionLocal
from sqlalchemy.orm import Session
from fastapi import Depends

def get_user_db():
    db = UserSessionLocal()
    try:
        yield db
    finally:
        db.close()
