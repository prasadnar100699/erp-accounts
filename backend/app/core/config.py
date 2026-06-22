# backend/app/core/config.py
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # Remote Document Service
    DOCUMENT_SERVICE_BASE_URL: str = "http://alchem.tejgroup.in:8085/alchem-inventory-local-testing"
    # Project basics
    PROJECT_NAME: str = "Alchem Accounts"
    VERSION: str = "1.0.0"
    API_V1_STR: str = "/api/v1"

    # Environment
    ENV: str = "development"

    # Security
    SECRET_KEY: str
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440  # 24 hours

    # Main application database
    DATABASE_URL: str
    # Derived or explicit main DB name (parsed from DATABASE_URL if not set)
    MAIN_DB_NAME: str = ""

    # External service URLs
    SALES_SERVICE_URL: str
    PURCHASE_SERVICE_URL: str
    SUPPLIER_SERVICE_URL: str
    USER_SERVICE_URL: str
    HRMS_EXPENSECLAIMS_SERVICE_URL: str = ""  # Optional

    # Sales DB connection
    SALES_DB_HOST: str
    SALES_DB_PORT: int = 3308
    SALES_DB_NAME: str
    SALES_DB_USER: str
    SALES_DB_PASSWORD: str

    # Purchase / Inventory DB connection
    PURCHASE_DB_HOST: str
    PURCHASE_DB_PORT: int = 3308
    INVENTORY_DB_NAME: str
    PURCHASE_DB_USER: str
    PURCHASE_DB_PASSWORD: str

    # User Service DB connection
    USER_DB_HOST: str
    USER_DB_PORT: int = 3308
    USER_DB_NAME: str
    USER_DB_USER: str
    USER_DB_PASSWORD: str

    # ───────────────────────────────────────────────
    # File Storage / Upload Settings
    UPLOAD_BASE_DIR: str = "/var/www/html/alchem-accounts/backend/images/uploads"
    PROOF_SUBDIR: str = "ap-proofs"
    SWIFT_SUBDIR: str = "swifts"

    # Public base URL (used only when full URLs are needed)
    PUBLIC_URL: str = "http://localhost:3232"

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )


# Global instance
settings = Settings()
# Derive main DB name from DATABASE_URL if not explicitly provided in env
try:
    raw = settings.DATABASE_URL or ""
    # DATABASE_URL format: dialect+driver://user:pass@host:port/dbname
    main_db = raw.split("/")[-1].split("?")[0].split("#")[0]
    if main_db:
        setattr(settings, "MAIN_DB_NAME", main_db)
    else:
        setattr(settings, "MAIN_DB_NAME", "")
except Exception:
    setattr(settings, "MAIN_DB_NAME", "")