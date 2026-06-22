import pkgutil
import importlib
import inspect
from typing import Optional

from sqlalchemy.orm import Session

from app.models.bank_slip_template import BankSlipTemplate
import uuid
from sqlalchemy import func
from app.services.bank_slips.base import BankSlipBase
from app.models.ar.ar_receipt import ARAuditLog

def _derive_bank_code_from_module(module_name: str) -> str:
    # e.g. bcb_slip -> BCB, ecobank_slip -> ECOBANK
    if module_name.endswith("_slip"):
        return module_name[: -len("_slip")].upper()
    return module_name.upper()


def seed_bank_slip_templates(db: Session, package: Optional[str] = "app.services.bank_slips") -> None:
    """Discover slip modules under `package` and insert templates if missing.

    This function is idempotent and will not overwrite existing records. It
    attempts to detect classes subclassing `BankSlipBase` and stores their
    module and class names in `bank_slip_templates` so admins can map them
    to bank IDs later.
    """
    print(f"[BankSlipSeeder] Starting discovery of slip classes in {package}...")
    try:
        pkg = importlib.import_module(package)
    except Exception as exc:
        print(f"[BankSlipSeeder] ✗ Could not import package {package}: {exc}")
        return

    found = 0
    for finder, name, ispkg in pkgutil.iter_modules(pkg.__path__):
        # Skip utility or base modules
        if name in ("__init__", "base", "factory") or name.endswith("_utils"):
            print(f"[BankSlipSeeder] Skipping module: {name}")
            continue

        full_module = f"{package}.{name}"
        print(f"[BankSlipSeeder] Inspecting module: {full_module}")
        try:
            module = importlib.import_module(full_module)
        except Exception as exc:
            print(f"[BankSlipSeeder] ✗ Failed to import slip module {full_module}: {exc}")
            continue

        for attr_name, obj in vars(module).items():
            if not inspect.isclass(obj):
                continue
            # Skip the abstract base itself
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
            
            print(f"[BankSlipSeeder] Found slip class: {slip_class} in {slip_module}")

            # Check existing by slip_module
            existing = (
                db.query(BankSlipTemplate)
                .filter(BankSlipTemplate.slip_module == slip_module)
                .first()
            )
            if existing:
                # Ensure existing entries have a UID and template_no
                # Prefer class-defined values if available
                updated = False
                
                class_template_no = getattr(obj, 'TEMPLATE_NO', None)
                class_template_uid = getattr(obj, 'TEMPLATE_UID', None)
                
                if not existing.template_uid:
                    existing.template_uid = class_template_uid or str(uuid.uuid4())
                    updated = True
                elif class_template_uid and existing.template_uid != class_template_uid:
                    # Update if class defines a different UID
                    existing.template_uid = class_template_uid
                    updated = True
                
                if existing.template_no is None:
                    if class_template_no is not None:
                        existing.template_no = class_template_no
                    else:
                        max_no = db.query(func.max(BankSlipTemplate.template_no)).scalar() or 0
                        existing.template_no = int(max_no) + 1
                    updated = True
                elif class_template_no and existing.template_no != class_template_no:
                    # Update if class defines a different number
                    existing.template_no = class_template_no
                    updated = True
                
                if updated:
                    try:
                        db.add(existing)
                        db.commit()
                        db.refresh(existing)
                        print(f"[BankSlipSeeder] ✓ Updated existing: {slip_module}.{slip_class} (no={existing.template_no}, uid={existing.template_uid})")
                    except Exception as exc:
                        db.rollback()
                        print(f"[BankSlipSeeder] ✗ Failed to update existing template: {exc}")
                        raise
                else:
                    print(f"[BankSlipSeeder] ℹ Existing unchanged: {slip_module}.{slip_class}")
                continue

            # Assign UID and sequential number (prefer class-defined values if available)
            template_no = getattr(obj, 'TEMPLATE_NO', None)
            template_uid = getattr(obj, 'TEMPLATE_UID', None)
            
            if template_no is None:
                max_no = db.query(func.max(BankSlipTemplate.template_no)).scalar() or 0
                template_no = int(max_no) + 1
            
            if template_uid is None:
                template_uid = str(uuid.uuid4())
            
            tpl = BankSlipTemplate(
                slip_module=slip_module,
                template_uid=template_uid,
                template_no=template_no,
            )
            db.add(tpl)
            found += 1
            print(f"[BankSlipSeeder] ✓ Queued: {slip_module} no={template_no}, uid={template_uid}")

    if found:
        try:
            db.commit()
            print(f"[BankSlipSeeder] ✓ Successfully seeded {found} bank slip template(s)")
        except Exception as exc:
            db.rollback()
            print(f"[BankSlipSeeder] ✗ Failed to commit bank slip templates: {exc}")
            raise
    else:
        print(f"[BankSlipSeeder] ℹ No new bank slip templates found to seed")
