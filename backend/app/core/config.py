from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # Logging
    LOG_LEVEL: str = ""

    # Project basics
    PROJECT_NAME: str = "Alchem Accounts"
    VERSION: str = "1.0.0"
    API_V1_STR: str = "/api/v1"

    # Environment
    ENV: str = "development"

    # FX Settings
    AUTO_FETCH_FX: bool = False

    # Security
    SECRET_KEY: str
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440

    # Main application database
    DATABASE_URL: str
    MAIN_DB_NAME: str = ""

    # External Service URLs
    SALES_SERVICE_URL: str = "http://alchem.tejgroup.in:8085/sales-service-local-testing"
    USER_SERVICE_URL: str = "http://alchem.tejgroup.in:8085/alchem-userservice-local-testing"
    PURCHASE_SERVICE_URL: str = ""
    SUPPLIER_SERVICE_URL: str = ""
    HRMS_EXPENSECLAIMS_SERVICE_URL: str = ""

    # Database Connections
    SALES_DB_HOST: str
    SALES_DB_PORT: int = 3030
    SALES_DB_NAME: str
    SALES_DB_USER: str
    SALES_DB_PASSWORD: str

    PURCHASE_DB_HOST: str
    PURCHASE_DB_PORT: int = 3030
    INVENTORY_DB_NAME: str
    PURCHASE_DB_USER: str
    PURCHASE_DB_PASSWORD: str

    USER_DB_HOST: str
    USER_DB_PORT: int = 3030
    USER_DB_NAME: str
    USER_DB_USER: str
    USER_DB_PASSWORD: str

    # File Storage
    UPLOAD_BASE_DIR: str = "/var/www/html/alchem-accounts/backend/images/uploads"
    PROOF_SUBDIR: str = "ap-proofs"
    SWIFT_SUBDIR: str = "swifts"

    # FX API
    FX_API_URL: str = ""
    FX_API_BASE: str = "BIF"
    FX_API_ENABLED: bool = False

    PUBLIC_URL: str = "http://10.10.50.56:3232"

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )


# Global instance
settings = Settings()

# Derive main DB name
try:
    raw = settings.DATABASE_URL or ""
    main_db = raw.split("/")[-1].split("?")[0].split("#")[0]
    if main_db:
        setattr(settings, "MAIN_DB_NAME", main_db)
except Exception:
    setattr(settings, "MAIN_DB_NAME", "")
