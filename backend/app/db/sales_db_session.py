# app/db/sales_db_session.py
from urllib.parse import quote_plus
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import QueuePool
from app.core.config import settings
import logging

logger = logging.getLogger(__name__)

# Build connection URL with properly quoted password
password = quote_plus(settings.SALES_DB_PASSWORD)
SALES_DATABASE_URL = f"mysql+pymysql://{settings.SALES_DB_USER}:{password}@{settings.SALES_DB_HOST}:{settings.SALES_DB_PORT}/{settings.SALES_DB_NAME}?charset=utf8mb4"

logger.info(f"Sales DB Connection: mysql+pymysql://{settings.SALES_DB_USER}:***@{settings.SALES_DB_HOST}:{settings.SALES_DB_PORT}/{settings.SALES_DB_NAME}")

logger.warning(
    f"[SALES DB DETAILS] "
    f"HOST={settings.SALES_DB_HOST} "
    f"PORT={settings.SALES_DB_PORT} "
    f"DB={settings.SALES_DB_NAME} "
    f"USER={settings.SALES_DB_USER}"
)

# Create engine with connection pooling
sales_engine = create_engine(
    SALES_DATABASE_URL,
    poolclass=QueuePool,
    pool_size=10,
    max_overflow=20,
    pool_recycle=3600,
    pool_pre_ping=True,  # Test connection before using from pool
    echo=False,
    connect_args={
        "connect_timeout": 10,
        "read_timeout": 30,
        "write_timeout": 30,
    }
)

# Test connection on startup
try:
    with sales_engine.connect() as conn:
        result = conn.execute(text("SELECT 1"))
        logger.info("✓ Sales database connection successful")
except Exception as e:
    logger.error(f"✗ Sales database connection failed: {str(e)}")

SalesSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=sales_engine)

def get_sales_db():
    db = SalesSessionLocal()
    try:
        yield db
    finally:
        db.close()