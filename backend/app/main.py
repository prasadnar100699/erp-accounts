# backend/app/main.py
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from contextlib import asynccontextmanager
from app.core.config import settings
from app.core.logging import setup_logging
from app.core.middleware import CorrelationIdMiddleware, AuditMiddleware
from app.core.exceptions import add_exception_handlers

from app.db.init_db import init_db

# Import routers
from app.api.v1 import router as v1_router
from app.api.v1 import invoice
from app.api.v1.ap import router as ap_router

setup_logging()


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    print("Starting up Alchem Accounts ERP...")
    try:
        init_db()
        print("→ Database ready")
    except Exception as e:
        print(f"Critical startup error: {e}")
        # You may choose to raise here or continue with degraded mode

    yield

    # Shutdown
    print("Shutting down...")


app = FastAPI(
    title="Alchem Accounts",
    version="1.0.0",
    description="Modern Financial ERP for Alchem Industries",
    docs_url="/docs" if settings.ENV == "development" else None,
    redoc_url=None,
)

# Serve uploaded files (proofs, swifts, etc.)
app.mount(
    "/uploads",
    StaticFiles(directory=settings.UPLOAD_BASE_DIR),
    name="uploads"
)

# ────────────────────────────────────────────────
# Custom middlewares
# ────────────────────────────────────────────────
# NOTE: CORS middleware is registered later (after custom middlewares)
# so it can reliably add Access-Control-Allow-* headers even when
# other middlewares or exception handlers generate errors.

# ────────────────────────────────────────────────
# Custom middlewares
# ────────────────────────────────────────────────
app.add_middleware(CorrelationIdMiddleware)
app.add_middleware(AuditMiddleware)

# Register CORS as the outermost middleware so responses (including errors)
# include the proper Access-Control headers for allowed origins.
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3232",
        "http://localhost:3232",
        "http://localhost:3232",
    ],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["*"],
    max_age=86400,
)

# ────────────────────────────────────────────────
# Startup: initialize DB
# ────────────────────────────────────────────────
@app.on_event("startup")
def startup_event():
    init_db()

# ────────────────────────────────────────────────
# Include API routers (all under /api/v1)
# ────────────────────────────────────────────────
app.include_router(v1_router, prefix=settings.API_V1_STR)
app.include_router(invoice.router, prefix=settings.API_V1_STR)
app.include_router(ap_router, prefix=settings.API_V1_STR)  # ← this was missing → now included

# ────────────────────────────────────────────────
# Global exception handlers
# ────────────────────────────────────────────────
add_exception_handlers(app)

# Optional root endpoint for testing
@app.get("/")
def root():
    return {"message": "Alchem Accounts API is running", "env": settings.ENV}