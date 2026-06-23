# app/api/v1/auth.py
from fastapi import APIRouter, HTTPException
from app.schemas.auth import LoginRequest, JwtResponse
from app.core.auth_client import auth_client

router = APIRouter(prefix="/auth", tags=["auth"])

@router.post("/signin", response_model=JwtResponse)
def login(payload: LoginRequest):
    return auth_client.signin(
        payload.username,
        payload.password,
        payload.otp
    )

