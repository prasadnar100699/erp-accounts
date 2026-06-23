# app/core/auth_client.py

import requests
from sqlalchemy import text
from app.db.user_db_session import UserSessionLocal
from fastapi import HTTPException, status
from app.core.config import settings
from app.core.logging import logger
from app.db.session import SessionLocal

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

        url = f"{self.base_url}/signin"

        payload = {
            "username": username,
            "password": password,
            "otp": otp,
        }

        log_payload = {
            "username": username,
            "password": "***",
            "otp": otp,
        }

        logger.info(f"Forwarding auth request to User Service: {url}")

        try:

            resp = requests.post(
                url,
                json=payload,
                timeout=10
            )

            if resp.status_code == 200:

                logger.info(
                    "User Service authentication successful"
                )

                auth_data = resp.json()

                # ─────────────────────────────────────────────
                # Load Company Context
                # ─────────────────────────────────────────────

                company = None
                fiscal = None

                try:

                    user_db = UserSessionLocal()

                    try:

                        company_row = user_db.execute(
                            text(f"""
                                SELECT
                                    company_key,
                                    company_name,
                                    default_currency
                                FROM {settings.USER_DB_NAME}.company_master
                                LIMIT 1
                            """)
                        ).fetchone()

                        if company_row:

                            company = {
                                "company_key": company_row.company_key,
                                "company_name": company_row.company_name,
                                "default_currency": company_row.default_currency,
                            }

                            fiscal_row = user_db.execute(
                                text(f"""
                                    SELECT
                                        current_fiscal_period_id
                                    FROM {settings.MAIN_DB_NAME}.company_fiscal_settings
                                    WHERE company_key = :company_key
                                    LIMIT 1
                                """),
                                {
                                    "company_key":
                                        company_row.company_key
                                }
                            ).fetchone()

                            if fiscal_row:

                                fiscal = {
                                    "fiscal_period_id":
                                        fiscal_row.current_fiscal_period_id,
                                    "fiscal_year": None
                                }

                    finally:
                        user_db.close()

                except Exception as fiscal_error:

                    logger.warning(
                        f"Failed loading company/fiscal "
                        f"context: {str(fiscal_error)}"
                    )

                # ─────────────────────────────────────────────
                # Enrich Auth Response
                # ─────────────────────────────────────────────

                auth_data["company"] = company
                auth_data["fiscal"] = fiscal

                return auth_data

            if resp.status_code == 401:
                logger.error(
                    f"User Service 401 Response: {resp.text}"
                )

                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Invalid username or password"
                )

                logger.warning(
                    f"User Service rejected credentials "
                    f"for user={username}"
                )

                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Invalid username or password",
                )

            logger.error(
                f"User Service auth failed: "
                f"{resp.status_code} {resp.text}"
            )

            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Authentication service error",
            )

        except requests.Timeout:

            logger.error(
                "Timeout while connecting to User Service"
            )

            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Authentication service timeout",
            )

        except requests.ConnectionError as e:

            logger.error(
                f"Cannot reach User Service: {str(e)}"
            )

            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Authentication service unreachable",
            )

        except HTTPException:
            raise

        except Exception as e:

            logger.exception(
                f"Unexpected authentication error: {str(e)}"
            )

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

        return True


# Global singleton
auth_client = AuthClient()
