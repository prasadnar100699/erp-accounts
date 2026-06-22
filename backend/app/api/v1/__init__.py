# app/api/v1/__init__.py  (keep this structure – it's good)

from fastapi import APIRouter

from .auth import router as auth_router
from .accounting import router as accounting_router
from .ap import router as ap_router
from .invoice import router as invoice_router
from .payment_mode import router as payment_mode_router
from .ar import router as ar_router
from .audit import router as audit_router
from .expenses import router as expenses_router
from .fx import router as fx_router
from .payments import router as payments_router
from .reports import router as reports_router
from app.api.v1 import ap
from .documents import router as documents_router

from .payment_terms import router as payment_terms_router
from .banks import router as banks_router
from .bank_slip_templates import router as bank_slip_templates_router

from .payment_waiting_list import router as payment_waiting_list_router
from .add_payment import router as add_payment_router
from .documents import router as documents_router

router = APIRouter()

# Public/auth endpoints (no extra prefix)
router.include_router(auth_router, tags=["authentication"])

# Module-specific routers (they already have their own prefixes defined)
router.include_router(accounting_router,        tags=["accounting"])
router.include_router(ar_router,                tags=["accounts-receivable"])
router.include_router(ap_router,                tags=["accounts-payable"])
router.include_router(ap.router, prefix="/ap",  tags=["Accounts Payable"])
router.include_router(payments_router,          tags=["payments"])
router.include_router(expenses_router,      tags=["expenses"])
router.include_router(fx_router,            tags=["fx-revaluation"])
router.include_router(reports_router,       tags=["reports"])
# router.include_router(sync_router,      tags=["sync"])
router.include_router(documents_router,     tags=["documents"])
# router.include_router(sync_router,      tags=["sync"])
router.include_router(payment_terms_router, tags=["payment-terms"])
router.include_router(banks_router, tags=["banks"])
router.include_router(bank_slip_templates_router, tags=["bank-slip-templates"])
router.include_router(payment_waiting_list_router, tags=["payment-waiting-list"])
router.include_router(add_payment_router, tags=["add-payment"])
router.include_router(ap_router, tags=["accounts-payable"])  # Ensure AP router is included with correct tags
router.include_router(invoice_router, tags=["invoices"])
router.include_router(payment_mode_router, tags=["payment-modes"])