import structlog
import logging

def setup_logging():
    structlog.configure(
        processors=[
            structlog.processors.JSONRenderer()
        ],
        logger_factory=structlog.stdlib.LoggerFactory(),
        cache_logger_on_first_use=True
    )
    logging.basicConfig(level=logging.INFO)

logger = structlog.get_logger()