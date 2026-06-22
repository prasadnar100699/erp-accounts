# app/schemas/auth.py
from pydantic import BaseModel
from typing import List

class LoginRequest(BaseModel):
    username: str
    password: str
    otp: int = 0

class JwtResponse(BaseModel):
    token: str          # main JWT
    type: str
    id: int
    username: str
    email: str
    roles: List[str]
    accessToken: str    # duplicate, but included
    tokenType: str

    class Config:
        from_attributes = True