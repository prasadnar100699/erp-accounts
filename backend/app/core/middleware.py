from fastapi import Request
from starlette.middleware.base import BaseHTTPMiddleware
from uuid import uuid4

from app.core.logging import logger

class CorrelationIdMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        correlation_id = request.headers.get("X-Correlation-ID", str(uuid4()))
        request.state.correlation_id = correlation_id
        response = await call_next(request)
        response.headers["X-Correlation-ID"] = correlation_id
        return response

class AuditMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        logger.info("Audit start", method=request.method, url=str(request.url))
        try:
            response = await call_next(request)
            logger.info("Audit end", status_code=response.status_code)
            return response
        except Exception as e:
            logger.error(f"HTTP error: {str(e)}")
            logger.info("Audit end", status_code=500)
            raise