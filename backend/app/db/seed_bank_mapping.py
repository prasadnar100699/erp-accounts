# backend/app/db/seed_bank_mapping.py
import pkgutil
import importlib
import inspect
from typing import Optional
import uuid

from sqlalchemy.orm import Session
from sqlalchemy import func

from app.models.bank_mapping import BankMapping
from app.services.bank_slips.base import BankSlipBase


def _derive_bank_code_from_module(module_name: str) -> str:
    """Derive bank code from module name (e.g., bcb_slip → BCB)"""
    if module_name.endswith("_slip"):
        return module_name[:-len("_slip")].upper()
    return module_name.upper()


def seed_bank_mappings(db: Session, package: Optional[str] = "app.services.bank_slips") -> None:
    """
    Discover slip modules and seed them into the new `bank_mapping` table.
    
    This seeder:
    1. Discovers all BankSlipBase subclasses
    2. Inserts/updates records in `bank_mapping`
    3. Preserves existing ledger mappings (if any) from the old bank_ledger_mapping table
    """
    print(f"[BankMappingSeeder] Starting discovery of slip classes in {package}...")

    try:
        pkg = importlib.import_module(package)
    except Exception as exc:
        print(f"[BankMappingSeeder] ✗ Could not import package {package}: {exc}")
        return

    found = 0
    for finder, name, ispkg in pkgutil.iter_modules(pkg.__path__):
        # Skip utility or base modules
        if name in ("__init__", "base", "factory") or name.endswith("_utils"):
            print(f"[BankMappingSeeder] Skipping module: {name}")
            continue

        full_module = f"{package}.{name}"
        print(f"[BankMappingSeeder] Inspecting module: {full_module}")

        try:
            module = importlib.import_module(full_module)
        except Exception as exc:
            print(f"[BankMappingSeeder] ✗ Failed to import slip module {full_module}: {exc}")
            continue

        for attr_name, obj in vars(module).items():
            if not inspect.isclass(obj):
                continue
            if obj is BankSlipBase:
                continue

            try:
                is_sub = issubclass(obj, BankSlipBase)
            except TypeError:
                is_sub = False

            if not is_sub:
                continue

            slip_class = obj.__name__
            slip_module = full_module
            bank_code = _derive_bank_code_from_module(name)

            print(f"[BankMappingSeeder] Found slip class: {slip_class} in {slip_module}")

            # === Check if this slip_module already exists in bank_mapping ===
            existing = (
                db.query(BankMapping)
                .filter(BankMapping.slip_module == slip_module)
                .first()
            )

            # Get template values from class attributes if defined
            class_template_no = getattr(obj, 'TEMPLATE_NO', None)
            class_template_uid = getattr(obj, 'TEMPLATE_UID', None)

            if existing:
                updated = False

                # Update template fields if missing or different
                if not existing.template_uid:
                    existing.template_uid = class_template_uid or str(uuid.uuid4())
                    updated = True
                elif class_template_uid and existing.template_uid != class_template_uid:
                    existing.template_uid = class_template_uid
                    updated = True

                if existing.template_no is None:
                    if class_template_no is not None:
                        existing.template_no = class_template_no
                    else:
                        max_no = db.query(func.max(BankMapping.template_no)).scalar() or 0
                        existing.template_no = int(max_no) + 1
                    updated = True
                elif class_template_no and existing.template_no != class_template_no:
                    existing.template_no = class_template_no
                    updated = True

                if updated:
                    try:
                        db.commit()
                        db.refresh(existing)
                        print(f"[BankMappingSeeder] ✓ Updated existing: {slip_module} (no={existing.template_no}, uid={existing.template_uid})")
                    except Exception as exc:
                        db.rollback()
                        print(f"[BankMappingSeeder] ✗ Failed to update: {exc}")
                        raise
                else:
                    print(f"[BankMappingSeeder] ℹ Existing unchanged: {slip_module}")
                continue

            # === Create new BankMapping entry ===
            template_no = class_template_no
            if template_no is None:
                max_no = db.query(func.max(BankMapping.template_no)).scalar() or 0
                template_no = int(max_no) + 1

            # Insert slip template metadata with bank_id and ledger_account_id as NULL (to be assigned manually later)
            new_mapping = BankMapping(
                bank_id=None,
                ledger_account_id=None,
                is_default=True,
                slip_module=slip_module,
                template_no=template_no,
                template_uid=class_template_uid or str(uuid.uuid4()),
            )
            db.add(new_mapping)
            found += 1
            print(f"[BankMappingSeeder] ✓ Inserted slip template: {slip_module} (no={template_no}, uid={new_mapping.template_uid}) [bank_id and ledger_account_id must be assigned manually]")

    if found:
        try:
            db.commit()
            print(f"[BankMappingSeeder] ✓ Successfully seeded {found} new bank mapping(s)")
        except Exception as exc:
            db.rollback()
            print(f"[BankMappingSeeder] ✗ Failed to commit bank mappings: {exc}")
            raise
    else:
        print(f"[BankMappingSeeder] ℹ No new bank slip templates found to seed")