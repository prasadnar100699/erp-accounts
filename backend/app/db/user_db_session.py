# app/db/user_db_session.py
from urllib.parse import quote_plus
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import QueuePool
from app.core.config import settings
import logging

logger = logging.getLogger(__name__)

# ────────────────────────────────────────────────
# Build safe, encoded connection URL
# ────────────────────────────────────────────────
password = quote_plus(settings.USER_DB_PASSWORD)
USER_DATABASE_URL = (
    f"mysql+pymysql://{settings.USER_DB_USER}:{password}@"
    f"{settings.USER_DB_HOST}:{settings.USER_DB_PORT}/"
    f"{settings.USER_DB_NAME}"
    "?charset=utf8mb4&"
    "connect_timeout=10&"
    "read_timeout=30&"
    "write_timeout=30"
)

# Hide password in logs
logger.info(
    f"User DB Connection string prepared: "
    f"mysql+pymysql://{settings.USER_DB_USER}:***@"
    f"{settings.USER_DB_HOST}:{settings.USER_DB_PORT}/"
    f"{settings.USER_DB_NAME}"
)

# ────────────────────────────────────────────────
# Create engine with production-friendly pooling
# ────────────────────────────────────────────────
user_engine = create_engine(
    USER_DATABASE_URL,
    poolclass=QueuePool,
    pool_size=10,
    max_overflow=20,
    pool_recycle=3600,
    pool_pre_ping=True,
    echo=False,
    future=True,
)

# ────────────────────────────────────────────────
# Test connection at startup (fail fast)
# ────────────────────────────────────────────────
try:
    with user_engine.connect() as conn:
        result = conn.execute(text("SELECT 1"))
        logger.info("✓ User Service DB connection successful")
except Exception as e:
    logger.error(f"✗ User Service DB connection failed: {str(e)}")

UserSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=user_engine)
