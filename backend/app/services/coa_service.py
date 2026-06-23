# backend/app/services/coa_service.py
from sqlalchemy.orm import Session
from sqlalchemy import select
from app.models.accounting.chart_of_accounts import ChartOfAccount
from app.models.ap.ap_supplier_account import APSupplierAccount
from app.models.ap.supplier_coa_mapping import SupplierCoaMapping
from app.models.integration.supplier import ExternalSupplier
from app.db.purchase_db_session import PurchaseSessionLocal
from decimal import Decimal
import logging

logger = logging.getLogger(__name__)

def ensure_supplier_ledger(
    db: Session,
    supplier_key: int,
    company_key: str = "1"
) -> int:
    """
    Ensure supplier has a payable ledger in COA under 'Accounts Payable'.
    Returns coa_account_id or raises exception on failure.
    """
    logger.info(f"[COA] ensure_supplier_ledger START | supplier_key={supplier_key} | company={company_key}")

    # 1. Check existing mapping
    mapping = db.execute(
        select(SupplierCoaMapping).where(SupplierCoaMapping.supplier_key == supplier_key)
    ).scalars().first()

    if mapping:
        logger.info(f"[COA] Found existing mapping â†’ coa_account_id={mapping.coa_account_id}")
        return mapping.coa_account_id

    # 2. Fetch supplier name
    purchase_db = PurchaseSessionLocal()
    try:
        supplier = purchase_db.query(ExternalSupplier).filter(
            ExternalSupplier.supplier_key == supplier_key,
            ExternalSupplier.is_delete == 0,
            ExternalSupplier.active_status == 1
        ).first()

        if not supplier:
            raise ValueError(f"Supplier {supplier_key} not found in supplier_master (is_delete=0, active=1)")

        supplier_name = (supplier.supplier_name or f"Supplier_{supplier_key}").strip()
        logger.info(f"[COA] Supplier name fetched: {supplier_name}")
    except Exception as fetch_err:
        logger.error(f"[COA] Failed to fetch supplier {supplier_key} from inventory DB: {str(fetch_err)}")
        raise
    finally:
        purchase_db.close()

    # 3. Find parent group (exact match on name + is_group)
    parent_group = db.execute(
        select(ChartOfAccount).where(
            ChartOfAccount.name == "Accounts Payable (Creditors)",
            ChartOfAccount.is_group == True
        )
    ).scalars().first()

    if not parent_group:
        # Fallback to code 2100
        parent_group = db.execute(
            select(ChartOfAccount).where(ChartOfAccount.code == "2100")
        ).scalars().first()

    if not parent_group:
        raise ValueError(
            "Accounts Payable group not found! "
            "Expected: name='Accounts Payable (Creditors)' or code='2100' with is_group=1. "
            "Please check chart_of_accounts table or seed in init_db.py"
        )

    logger.info(f"[COA] Parent group found: id={parent_group.id}, code={parent_group.code}, name={parent_group.name}")


    # 4. Create ledger if code not exists (format: 2100-<supplier_key_padded>)
    ledger_code = f"2100-{int(supplier_key):04d}"
    existing = db.execute(
        select(ChartOfAccount).where(ChartOfAccount.code == ledger_code)
    ).scalars().first()

    if existing:
        logger.warning(f"[COA] Ledger code {ledger_code} already exists â†’ reusing id={existing.id}")
        ledger = existing
    else:
        ledger_name = f"Creditors - {supplier_name}"
        ledger = ChartOfAccount(
            code=ledger_code,
            name=ledger_name,
            description=f"Auto-created payable ledger for {supplier_name} (key: {supplier_key})",
            account_type="LIABILITY",
            normal_balance="CREDIT",
            allow_posting=True,
            is_group=False,
            is_locked=False,
            system_account=False,
            is_active=True,
            currency="USD",  # Change to supplier currency if needed
            parent_id=parent_group.id,
            is_default_control=False
        )
        db.add(ledger)
        db.flush()
        logger.info(f"[COA] New ledger created: code={ledger_code}, id={ledger.id}, name={ledger_name}")

    # 5. Create mapping
    new_mapping = SupplierCoaMapping(
        supplier_key=supplier_key,
        coa_account_id=ledger.id,
        company_key=company_key
    )
    db.add(new_mapping)
    db.flush()

    # 6. Update ap_supplier_account
    sup_acct = db.query(APSupplierAccount).filter(
        APSupplierAccount.supplier_key == supplier_key
    ).first()

    if not sup_acct:
        sup_acct = APSupplierAccount(
            supplier_key=supplier_key,
            company_key=company_key,
            outstanding_amount=Decimal("0.00"),
            on_account_amount=Decimal("0.00"),
            advance_amount=Decimal("0.00"),
            unallocated_amount=Decimal("0.00")
        )
        db.add(sup_acct)

    sup_acct.coa_ledger_id = ledger.id
    db.flush()

    logger.info(f"[COA] SUCCESS | supplier={supplier_key} â†’ coa_account_id={ledger.id} ({ledger.code})")
    return ledger.id