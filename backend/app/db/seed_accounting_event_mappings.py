# backend/app/db/seed_accounting_event_mappings.py
from sqlalchemy.orm import Session
from app.models.accounting import AccountingEvent, AccountingEventMappingLine, ChartOfAccount
from app.db.session import SessionLocal


def get_account_by_code(db: Session, code: str) -> ChartOfAccount | None:
    return db.query(ChartOfAccount).filter_by(code=code, is_active=True).first()


def seed_default_event_mappings(db: Session):
    """
    Production-ready event mappings for pharma wholesale distribution.
    - Uses dynamic sources wherever possible (customer_ledger, payment_mode_ledger, etc.)
    - Idempotent — only adds if missing
    """
    print("→ Seeding pharma-ready event mappings...")

    # Core control accounts (should already be seeded)
    ar_acc    = get_account_by_code(db, "1200")  # Debtors / AR
    ap_acc    = get_account_by_code(db, "2100")  # Creditors / AP
    sales_acc = get_account_by_code(db, "4100")  # Sales - Medicines
    purchase_acc = get_account_by_code(db, "5100")  # Purchase Cost - Medicines
    tax_out   = get_account_by_code(db, "2200")  # Taxes Payable (output VAT)

    if not all([ar_acc, ap_acc, sales_acc, purchase_acc, tax_out]):
        print("⚠ Missing core control accounts — cannot seed mappings")
        return

    added = 0

    # ── 1. SALES_INVOICE ───────────────────────────────────────────────────────
    event = db.query(AccountingEvent).filter_by(event_code="SALES_INVOICE").first()
    if event and not db.query(AccountingEventMappingLine).filter_by(event_id=event.id).count():
        db.add_all([
            AccountingEventMappingLine(
                event_id=event.id, sequence=10,
                is_dynamic=True, dynamic_source="customer_ledger",
                entry_type="DEBIT", source_field="total_amount",
                description="Debit to Customer (AR) account"
            ),
            AccountingEventMappingLine(
                event_id=event.id, sequence=20,
                account_id=sales_acc.id,
                entry_type="CREDIT", source_field="net_amount",
                description="Credit to Sales - Medicines"
            ),
            AccountingEventMappingLine(
                event_id=event.id, sequence=30,
                account_id=tax_out.id,
                entry_type="CREDIT", source_field="tax_amount",
                description="Credit to Output VAT / Taxes Payable"
            ),
        ])
        added += 3

    # ── 2. CUSTOMER_PAYMENT ────────────────────────────────────────────────────
    event = db.query(AccountingEvent).filter_by(event_code="CUSTOMER_PAYMENT").first()
    if event and not db.query(AccountingEventMappingLine).filter_by(event_id=event.id).count():
        db.add_all([
            AccountingEventMappingLine(
                event_id=event.id, sequence=10,
                is_dynamic=True, dynamic_source="payment_mode_ledger",
                entry_type="DEBIT", source_field="receipt_amount",
                description="Debit to Cash/Bank (from payment mode)"
            ),
            AccountingEventMappingLine(
                event_id=event.id, sequence=20,
                is_dynamic=True, dynamic_source="customer_ledger",
                entry_type="CREDIT", source_field="receipt_amount",
                description="Credit to Customer (AR) account"
            ),
        ])
        added += 2

    # ── 3. PURCHASE_INVOICE ────────────────────────────────────────────────────
    event = db.query(AccountingEvent).filter_by(event_code="PURCHASE_INVOICE").first()
    if event and not db.query(AccountingEventMappingLine).filter_by(event_id=event.id).count():
        db.add_all([
            AccountingEventMappingLine(
                event_id=event.id, sequence=10,
                account_id=purchase_acc.id,
                entry_type="DEBIT", source_field="net_amount",
                description="Debit to Purchase Cost - Medicines"
            ),
            AccountingEventMappingLine(
                event_id=event.id, sequence=20,
                is_dynamic=True, dynamic_source="supplier_ledger",
                entry_type="CREDIT", source_field="total_amount",
                description="Credit to Supplier (AP) account"
            ),
            AccountingEventMappingLine(
                event_id=event.id, sequence=30,
                account_id=tax_out.id,
                entry_type="DEBIT", source_field="tax_amount",  # Input tax recoverable
                description="Debit to Input VAT / Tax Credit"
            ),
        ])
        added += 3

    # ── 4. SUPPLIER_PAYMENT ────────────────────────────────────────────────────
    event = db.query(AccountingEvent).filter_by(event_code="SUPPLIER_PAYMENT").first()
    if event and not db.query(AccountingEventMappingLine).filter_by(event_id=event.id).count():
        db.add_all([
            AccountingEventMappingLine(
                event_id=event.id, sequence=10,
                is_dynamic=True, dynamic_source="supplier_ledger",
                entry_type="DEBIT", source_field="amount",
                description="Debit to Supplier (AP) account"
            ),
            AccountingEventMappingLine(
                event_id=event.id, sequence=20,
                is_dynamic=True, dynamic_source="payment_mode_ledger",
                entry_type="CREDIT", source_field="amount",
                description="Credit to Cash/Bank (from payment mode)"
            ),
        ])
        added += 2

    if added > 0:
        db.commit()
        print(f"→ Added {added} pharma-ready mapping lines")
    else:
        print("→ All event mappings already seeded")


def run_seed():
    db = SessionLocal()
    try:
        seed_default_event_mappings(db)  # ← yeh sahi naam use karo
    finally:
        db.close()


if __name__ == "__main__":
    run_seed()