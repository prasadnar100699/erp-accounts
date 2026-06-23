Alchem Accounts - Enterprise Accounting System
Alchem Accounts is a standalone, audit-ready enterprise financial accounting system designed specifically for Alchem Industries. It manages complete financial books while integrating with external operational systems (Sales, Purchase, Supplier) via APIs.
This system focuses exclusively on financial accounting — no sales orders, purchase orders, or inventory management.
Features

Full General Ledger with double-entry accounting
Accounts Receivable (AR) and Accounts Payable (AP) management
Multi-currency support with automatic FX revaluation
Sales invoice and purchase bill ingestion from external systems
Payment allocation (partial, bulk, multi-currency)
Expense posting with GL classification
Comprehensive financial reports (Trial Balance, Aging, etc.)
Immutable audit trail and user action logging
Period locking and fiscal year management
Tax tracking (VAT/GST, withholding)
Idempotent sync with external services
Role-based access control (Accountant, Finance Manager, Auditor, Admin)

Architecture
textFrontend (React + Vite + TypeScript)
        ↓ REST APIs
FastAPI Backend (Python)
        ↓
Business Services & Ledger Engine
        ↓
MySQL 8.x Database
        ↓
External Services (Sales / Purchase / Supplier)
Key Principles

Domain-Driven Design with strict modularity
Ledger as single source of truth — no balance changes bypass the ledger engine
Auditability by design — immutable logs
API-first with clear contracts
Anti-corruption layer for external integrations

Technology Stack
Frontend

React 18 + TypeScript
Vite
Modular UI components (Dashboard, AR/AP Aging, GL, etc.)

Backend

Python 3.12
FastAPI (async REST APIs)
SQLAlchemy 2.0 (ORM)
Alembic (migrations)
Pydantic (validation & settings)
PyJWT (authentication)
Structlog (structured logging)
APScheduler (background tasks)

Database

MySQL 8.x (ACID-compliant, strict mode)

Project Structure
backend/
├── app/
│   ├── main.py                  # FastAPI app initialization
│   ├── core/                    # Config, security, logging, middleware
│   ├── db/                      # Session, base, utilities
│   ├── models/                  # SQLAlchemy ORM models (by domain)
│   ├── schemas/                 # Pydantic API contracts
│   ├── repositories/            # Data access layer (queries only)
│   ├── services/                # Business logic
│   ├── ledger_engine/           # Core posting engine, rules, validators
│   ├── api/v1/                  # Thin API controllers (routers)
│   ├── integrations/            # Anti-corruption layer for external APIs
│   ├── tasks/                   # Background jobs (sync, FX reval)
│   └── tests/                   # Unit, integration, API tests
├── migrations/                  # Alembic migrations
├── alembic.ini
├── Dockerfile
├── docker-compose.yml
├── requirements.txt
├── .env                         # Environment variables (not tracked)
└── README.md
Quick Start (Development)
Prerequisites

Python 3.12
MySQL 8.x
Node.js 18+ (for frontend)

Backend Setup
Bash# Clone and navigate
cd backend

# Create virtual environment
python3 -m venv venv
source venv/bin/activate

# Install dependencies
pip install -r requirements.txt

# Copy and configure environment
cp .env.example .env
# Edit .env with your values (see below)

# Initialize database
mysql -u root -p -e "CREATE DATABASE `alchem_accounts` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"

# Start server
python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8282
uvicorn app.main:app --reload --host 0.0.0.0 --port 8282
API will be available at: http://localhost:8282
Interactive docs: http://localhost:8282/docs
Frontend Setup
Bashcd ../frontend
npm install
npm run dev
Frontend runs on: http://localhost:5173
Environment Variables (.env)
Create .env in backend/ with:
envPROJECT_NAME=Alchem Accounts
VERSION=1.0.0
API_V1_STR=/api/v1

# Strong random key (generate with: python -c 'import secrets; print(secrets.token_hex(32))')
SECRET_KEY=your_very_long_random_secret_key_here

ACCESS_TOKEN_EXPIRE_MINUTES=1440

# MySQL connection
DATABASE_URL=mysql+pymysql://alchem_user:alchem_password@localhost:3306/`alchem_accounts`

# External service endpoints (update when available)
SALES_SERVICE_URL=http://localhost:8001/api/v1
PURCHASE_SERVICE_URL=http://localhost:8002/api/v1
SUPPLIER_SERVICE_URL=http://localhost:8003/api/v1
Create a .env.example for team sharing (without secrets).
Database Migrations
Bash# Create new migration
alembic revision --autogenerate -m "description"

# Apply migrations
alembic upgrade head

# Downgrade
alembic downgrade -1
Ensure migrations/env.py imports:
Pythonfrom app.db.base import Base
target_metadata = Base.metadata
Security

JWT-based authentication
Role-based endpoints (extend as needed)
Correlation ID tracking
Structured audit logging
Period locking enforcement

Background Tasks

Scheduled sync from external systems
Periodic FX revaluation
Report generation

Powered by APScheduler.
Testing
Bashpytest tests/
Structure includes unit, integration, and API tests.
Deployment
Docker (Recommended)
Bashdocker-compose up --build
Services:

backend: FastAPI on port 8282
db: MySQL
(Frontend can be built and served via Nginx)

Production Notes

Use strong SECRET_KEY
Enable HTTPS
Set up log aggregation
Regular database backups
Restrict .env permissions (chmod 600 .env)

Future Enhancements

Webhook support from external systems
Approval workflows
Multi-entity / consolidation
BI tool integration
Full IFRS compliance reports

Contributing

Fork the repository
Create feature branch
Follow existing code style and structure
Add tests
Submit pull request

License
Proprietary — Alchem Industries Internal Use Only

Alchem Accounts — Serious financial controls for serious business.