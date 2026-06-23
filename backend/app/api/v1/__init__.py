# backend/app/api/v1/__init__.py
from fastapi import APIRouter

# ───────────────────────────────────────────────
# IMPORT ROUTERS
# ───────────────────────────────────────────────

from .auth import router as auth_router
from .accounting import router as accounting_router
from .general_ledger import router as general_ledger_router
from .journal import router as journal_router

# AP
from .ap import router as ap_router
from .ap_state import router as ap_state_router
from app.api.v1.ap_notes import router as ap_notes_router
from .agent_payments import router as agent_payments_router

# AR
from .ar import router as ar_router
from .ar_sync_all_invoices import router as ar_sync_router

# Core
from .invoice import router as invoice_router
from .payment_mode import router as payment_mode_router
from .payments import router as payments_router
from .add_payment import router as add_payment_router

# Company / Master
from .company import router as company_router
from .coa import router as coa_router
from .banks import router as banks_router
from .payment_terms import router as payment_terms_router
from .fiscal_period import router as fiscal_period_router

# FX
from .fx import router as fx_router
from .fx_mapping import router as fx_mapping_router
# Other modules
from .expenses import router as expenses_router
from .agent_invoices import router as agent_invoices_router
from .sti_invoices import router as sti_invoices_router
from .reports import router as reports_router
from .audit import router as audit_router
from .documents import router as documents_router
from .bank_slip_templates import router as bank_slip_templates_router
from .payment_waiting_list import router as payment_waiting_list_router
from .voucher_pdf import router as voucher_pdf_router

# Reports
from .trial_balance import router as trial_balance_router
from .profit_loss import router as profit_loss_router
from .balance_sheet import router as balance_sheet_router
from .cash_flow import router as cash_flow_router
# ───────────────────────────────────────────────
# MAIN ROUTER
# ───────────────────────────────────────────────

router = APIRouter()


# ───────────────────────────────────────────────
# AUTH
# ───────────────────────────────────────────────

router.include_router(auth_router, tags=["authentication"])


# ───────────────────────────────────────────────
# CORE ACCOUNTING MODULES
# ───────────────────────────────────────────────
router.include_router(accounting_router, tags=["accounting"])
router.include_router(general_ledger_router, tags=["general-ledger"])
router.include_router(journal_router, tags=["journal"])

# AR (business APIs)
router.include_router(ar_router, prefix="/ar", tags=["accounts-receivable"])

# AR SYNC (separate clean endpoint)
router.include_router(ar_sync_router, prefix="/ar-sync", tags=["ar-sync"])

# AP (business APIs)
router.include_router(ap_router, prefix="/ap", tags=["accounts-payable"])

# AP Notes (Credit/Debit Notes) - separate module due to complexity and volume
router.include_router(ap_notes_router)

# AP STATE (sync / state)
router.include_router(ap_state_router, prefix="/ap-state", tags=["ap-state"])


# ───────────────────────────────────────────────
# PAYMENTS / EXPENSES
# ───────────────────────────────────────────────

router.include_router(payments_router, tags=["payments"])
router.include_router(add_payment_router, tags=["add-payment"])
router.include_router(expenses_router, tags=["expenses"])
router.include_router(agent_invoices_router, tags=["agent-invoices"])
router.include_router(agent_payments_router, tags=["agent-payments"])
router.include_router(sti_invoices_router, tags=["STI Invoices"])
# ───────────────────────────────────────────────
# FX MODULE
# ───────────────────────────────────────────────

router.include_router(fx_router, prefix="/fx", tags=["fx-revaluation"])
router.include_router(fx_mapping_router, prefix="/fx", tags=["fx-mapping"])


# ───────────────────────────────────────────────
# MASTER DATA
# ───────────────────────────────────────────────

router.include_router(company_router, tags=["company"])
router.include_router(coa_router, prefix="/masters", tags=["coa"])
router.include_router(banks_router, tags=["banks"])
router.include_router(payment_terms_router, tags=["payment-terms"])
router.include_router(fiscal_period_router, tags=["fiscal-period"])


# ───────────────────────────────────────────────
# DOCUMENTS / REPORTS
# ───────────────────────────────────────────────

router.include_router(documents_router, tags=["documents"])
router.include_router(reports_router, tags=["reports"])
router.include_router(audit_router, tags=["audit"])
router.include_router(voucher_pdf_router, tags=["voucher-pdf"])


# ───────────────────────────────────────────────
# OTHER UTILITIES
# ───────────────────────────────────────────────

router.include_router(invoice_router, tags=["invoices"])
router.include_router(payment_mode_router, tags=["payment-modes"])
router.include_router(bank_slip_templates_router, tags=["bank-slip-templates"])
router.include_router(payment_waiting_list_router, tags=["payment-waiting-list"])

# ───────────────────────────────────────────────
# TRIAL BALANCE
# ───────────────────────────────────────────────
router.include_router(
trial_balance_router,
prefix="/trial-balance",
tags=["trial-balance"]
)

router.include_router(
profit_loss_router,
prefix="/profit-loss",
tags=["Profit & Loss"]
)

router.include_router(
    balance_sheet_router,
    prefix="/balance-sheet",
    tags=["Balance Sheet"],
)

router.include_router(cash_flow_router)