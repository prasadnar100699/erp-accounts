# app/core/exceptions.py
from fastapi import Request, HTTPException
from fastapi.responses import JSONResponse
from app.core.logging import logger
from app.core.config import settings


# Custom Exception Classes
class ValidationError(Exception):
    """Validation rule violation error"""
    pass


class RecordNotFoundError(Exception):
    """Record not found in database"""
    pass



class StateTransitionError(Exception):
    """Invalid state transition"""
    pass

class AuthorizationError(Exception):
    """Unauthorized action attempted"""
    pass


class ImmutabilityError(Exception):
    """Attempt to modify immutable record"""
    pass


# Exception Handlers
async def http_exception_handler(request: Request, exc: HTTPException):
    logger.error(f"HTTP error: {exc.detail}")
    origin = request.headers.get("origin")
    headers = {}
    if origin:
        headers["Access-Control-Allow-Origin"] = origin
        headers["Vary"] = "Origin"
        headers["Access-Control-Allow-Credentials"] = "false"
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail}, headers=headers)

async def general_exception_handler(request: Request, exc: Exception):
    logger.error(f"Unhandled error: {str(exc)}", exc_info=True)
    origin = request.headers.get("origin")
    headers = {}
    if origin:
        headers["Access-Control-Allow-Origin"] = origin
        headers["Vary"] = "Origin"
        headers["Access-Control-Allow-Credentials"] = "false"
    detail_msg = "Internal server error"
    if getattr(settings, "ENV", "production") == "development":
        detail_msg = str(exc)

    return JSONResponse(
        status_code=500,
        content={"detail": detail_msg},
        headers=headers
    )

def add_exception_handlers(app):
    app.add_exception_handler(HTTPException, http_exception_handler)
    app.add_exception_handler(Exception, general_exception_handler)  # Catch-all