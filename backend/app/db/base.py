from sqlalchemy.orm import declarative_base

Base = declarative_base()

# IMPORT ALL MODELS HERE - but NOT the subpackage models to avoid circular imports
# Instead rely on init_db.py to import all subpackages
from app.models.accounting.chart_of_accounts import ChartOfAccount
from app.models.accounting.general_ledger import GeneralLedgerEntry
from app.models.integration.customer import Customer
from app.models.bank_slip_template import BankSlipTemplate
from app.models.audit.audit_log import AuditLog


# add others as you build
