# app/core/auth_client.py

import requests
from fastapi import HTTPException, status
from app.core.config import settings
from app.core.logging import logger


class AuthClient:
    """
    AuthClient acts as a strict proxy to the external User Service.
    It mirrors the User Service authentication contract exactly.
    """

    def __init__(self):
        # USER_SERVICE_URL example:
        # http://alchem.tejgroup.in:8085/alchem-userservice-local-testing/api/auth
        self.base_url = settings.USER_SERVICE_URL.rstrip("/")

    def signin(self, username: str, password: str, otp: int = 0) -> dict:
        """
        Forward login request to User Service.

        Expected User Service contract:
        POST /signin
        Content-Type: application/json
        {
            "username": "...",
            "password": "...",
            "otp": 0
        }
        """

        url = f"{self.base_url}/signin"

        payload = {
            "username": username,
            "password": password,
            "otp": otp,
        }

        # Mask password in logs
        log_payload = {
            "username": username,
            "password": "***",
            "otp": otp,
        }

        logger.info(f"Forwarding auth request to User Service: {url}")
        logger.debug(f"Auth payload: {log_payload}")

        try:
            resp = requests.post(url, json=payload, timeout=10)

            if resp.status_code == 200:
                logger.info("User Service authentication successful")
                return resp.json()

            if resp.status_code == 401:
                logger.warning(
                    f"User Service rejected credentials for user={username}"
                )
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Invalid username or password",
                )

            # Any other unexpected response
            logger.error(
                f"User Service auth failed: {resp.status_code} {resp.text}"
            )
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Authentication service error",
            )

        except requests.Timeout:
            logger.error("Timeout while connecting to User Service")
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Authentication service timeout",
            )

        except requests.ConnectionError as e:
            logger.error(f"Cannot reach User Service: {str(e)}")
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Authentication service unreachable",
            )

        except HTTPException:
            # Re-raise FastAPI HTTP exceptions as-is
            raise

        except Exception as e:
            logger.exception(f"Unexpected authentication error: {str(e)}")
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Internal authentication error",
            )

    def validate_token(self, token: str) -> bool:
        """
        Lightweight JWT sanity check.
        NOTE:
        This does NOT verify signature or expiry.
        Proper validation should be done via JWK / public key if available.
        """

        if not token:
            logger.warning("Token validation failed: empty token")
            return False

        parts = token.split(".")
        if len(parts) != 3:
            logger.warning("Token validation failed: invalid JWT format")
            return False

        logger.debug("Token format validation passed")
        return True


# Global singleton
auth_client = AuthClient()
