# backend/app/core/logging.py
import logging
import sys
import structlog

from app.core.config import settings


def setup_logging():

    # ---------------------------------------------------------
    # Log level from settings (env) or fallback to ENV
    # ---------------------------------------------------------
    level_str = settings.LOG_LEVEL.upper() if settings.LOG_LEVEL else ""
    if level_str == "DEBUG":
        LOG_LEVEL = logging.DEBUG
    elif level_str == "INFO":
        LOG_LEVEL = logging.INFO
    elif level_str == "WARNING":
        LOG_LEVEL = logging.WARNING
    elif level_str == "ERROR":
        LOG_LEVEL = logging.ERROR
    elif level_str == "CRITICAL":
        LOG_LEVEL = logging.CRITICAL
    else:
        LOG_LEVEL = logging.DEBUG if settings.ENV == "development" else logging.WARNING

    # ---------------------------------------------------------
    # Standard logging config
    # ---------------------------------------------------------
    logging.basicConfig(
        level=LOG_LEVEL,
        format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
        handlers=[
            logging.StreamHandler(sys.stdout)
        ],
    )

    # ---------------------------------------------------------
    # Structlog config
    # ---------------------------------------------------------
    structlog.configure(
        processors=[
            structlog.processors.TimeStamper(fmt="iso"),
            structlog.processors.add_log_level,
            structlog.processors.JSONRenderer()
        ],
        logger_factory=structlog.stdlib.LoggerFactory(),
        cache_logger_on_first_use=True,
    )

    # ---------------------------------------------------------
    # Disable noisy SQLAlchemy logs
    # ---------------------------------------------------------
    logging.getLogger("sqlalchemy.engine").setLevel(logging.ERROR)
    logging.getLogger("sqlalchemy.pool").setLevel(logging.ERROR)
    logging.getLogger("sqlalchemy.dialects").setLevel(logging.ERROR)

    # ---------------------------------------------------------
    # Reduce uvicorn noise
    # ---------------------------------------------------------
    logging.getLogger("uvicorn.access").disabled = True
    logging.getLogger("uvicorn.error").setLevel(logging.ERROR)

    # ---------------------------------------------------------
    # App logs
    # ---------------------------------------------------------
    logging.getLogger("app").setLevel(logging.ERROR)


logger = structlog.get_logger()