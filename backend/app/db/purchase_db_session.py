# app/db/purchase_db_session.py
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
password = quote_plus(settings.PURCHASE_DB_PASSWORD)
PURCHASE_DATABASE_URL = (
    f"mysql+pymysql://{settings.PURCHASE_DB_USER}:{password}@"
    f"{settings.PURCHASE_DB_HOST}:{settings.PURCHASE_DB_PORT}/"
    f"{settings.INVENTORY_DB_NAME}"
    "?charset=utf8mb4&"
    "connect_timeout=10&"
    "read_timeout=30&"
    "write_timeout=30"
)

# Hide password in logs
logger.info(
    f"Purchase DB Connection string prepared: "
    f"mysql+pymysql://{settings.PURCHASE_DB_USER}:***@"
    f"{settings.PURCHASE_DB_HOST}:{settings.PURCHASE_DB_PORT}/"
    f"{settings.INVENTORY_DB_NAME}"
)

# ────────────────────────────────────────────────
# Create engine with production-friendly pooling
# ────────────────────────────────────────────────
purchase_engine = create_engine(
    PURCHASE_DATABASE_URL,
    poolclass=QueuePool,
    pool_size=10,           # number of persistent connections
    max_overflow=20,        # allow bursts up to 30 total
    pool_recycle=3600,      # recycle after 1 hour
    pool_pre_ping=True,     # verify connection before checkout
    echo=False,             # set to True only for debugging
    future=True,            # use SQLAlchemy 2.0 style (recommended)
)

# ────────────────────────────────────────────────
# Test connection at startup (fail fast)
# ────────────────────────────────────────────────
try:
    with purchase_engine.connect() as conn:
        conn.execute(text("SELECT 1"))
    logger.info("✓ Purchase database connection test successful")
except Exception as e:
    logger.error("✗ Purchase database connection failed", exc_info=True)
    # You could raise here in production to prevent starting with broken DB
    # raise RuntimeError("Cannot connect to Purchase/Inventory DB") from e

# ────────────────────────────────────────────────
# Session factory for dependency injection
# ────────────────────────────────────────────────
PurchaseSessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=purchase_engine,
    future=True,            # consistent with engine
)

def get_purchase_db():
    """FastAPI dependency: yields a session and ensures it's closed."""
    db = PurchaseSessionLocal()
    try:
        yield db
    finally:
        db.close()