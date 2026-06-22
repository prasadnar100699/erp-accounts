#!/usr/bin/env python3
"""Verify AP Ledger system is properly initialized."""

import sys
import traceback
from datetime import date
from decimal import Decimal

def verify_imports():
    """Verify all required modules can be imported."""
    print("🔍 Checking imports...")
    
    try:
        from app.db.base import Base
        print("  ✓ Base imported")
    except Exception as e:
        print(f"  ❌ Failed to import Base: {e}")
        return False
    
    try:
        from app.models.ap.ap_payment import APPayment
        print("  ✓ APPayment imported")
    except Exception as e:
        print(f"  ❌ Failed to import APPayment: {e}")
        return False
    
    try:
        from app.models.ap.ap_ledger import APLedger, APLedgerSourceType
        print("  ✓ APLedger imported")
    except Exception as e:
        print(f"  ❌ Failed to import APLedger: {e}")
        return False
    
    try:
        from app.models.ap.ap_receipt_allocation import APReceiptAllocation
        print("  ✓ APReceiptAllocation imported")
    except Exception as e:
        print(f"  ❌ Failed to import APReceiptAllocation: {e}")
        return False
    
    try:
        from app.models.ap.ap_supplier_account import APSupplierAccount
        print("  ✓ APSupplierAccount imported")
    except Exception as e:
        print(f"  ❌ Failed to import APSupplierAccount: {e}")
        return False
    
    try:
        from app.services.ap_ledger_service import APLedgerService
        print("  ✓ APLedgerService imported")
    except Exception as e:
        print(f"  ❌ Failed to import APLedgerService: {e}")
        return False
    
    return True

def verify_table_registration():
    """Verify tables are registered with SQLAlchemy."""
    print("\n🔍 Checking table registration...")
    
    try:
        from app.db.base import Base
        import app.models.ap  # Trigger registration
        
        ap_tables = [t.name for t in Base.metadata.tables.values() if 'ap_' in t.name]
        print(f"  ✓ Found AP tables: {ap_tables}")
        
        # Note: ap_payments (plural) is the actual table name in the database
        expected = {'ap_payments', 'ap_ledger', 'ap_receipt_allocation', 'ap_supplier_account', 'ap_aging'}
        found = set(ap_tables)
        
        if expected.issubset(found):
            print("  ✓ All required tables registered")
            return True
        else:
            missing = expected - found
            print(f"  ❌ Missing tables: {missing}")
            return False
    except Exception as e:
        print(f"  ❌ Error checking tables: {e}")
        traceback.print_exc()
        return False

def verify_service_instantiation():
    """Verify APLedgerService can be instantiated."""
    print("\n🔍 Checking service instantiation...")
    
    try:
        from app.services.ap_ledger_service import APLedgerService
        
        # Create a mock session (won't actually connect)
        class MockQuery:
            def __init__(self):
                self.result = None
            
            def filter(self, *args):
                return self
            
            def first(self):
                return None
            
            def scalar(self):
                return 0
        
        class MockResult:
            def scalar(self):
                return 0
        
        class MockSession:
            def query(self, model):
                return MockQuery()
            
            def add(self, obj):
                pass
            
            def flush(self):
                pass
            
            def execute(self, statement):
                return MockResult()
        
        service = APLedgerService(MockSession())
        print("  ✓ APLedgerService instantiated")
        
        # Try generating a receipt number
        receipt_no = service.generate_receipt_no()
        print(f"  ✓ Receipt number generated: {receipt_no}")
        
        return True
    except Exception as e:
        print(f"  ❌ Error instantiating service: {e}")
        traceback.print_exc()
        return False

def main():
    """Run all verifications."""
    print("=" * 60)
    print("AP LEDGER SYSTEM VERIFICATION")
    print("=" * 60)
    
    checks = [
        verify_imports(),
        verify_table_registration(),
        verify_service_instantiation(),
    ]
    
    print("\n" + "=" * 60)
    if all(checks):
        print("✅ ALL CHECKS PASSED - System is ready!")
        return 0
    else:
        print("❌ SOME CHECKS FAILED - Please review errors above")
        return 1

if __name__ == '__main__':
    sys.exit(main())
