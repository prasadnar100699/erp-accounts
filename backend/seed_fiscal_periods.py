#!/usr/bin/env python3
"""Quick script to seed fiscal periods"""
from datetime import date
from app.db.session import SessionLocal
from app.models.masters.fiscal_period import FiscalPeriod
from app.models.masters.company_fiscal_settings import CompanyFiscalSettings

db = SessionLocal()

try:
    # Check if FY 2026 already exists
    existing = db.query(FiscalPeriod).filter(
        FiscalPeriod.company_key == 1,
        FiscalPeriod.year == 2026
    ).first()
    
    if existing:
        print(f"FY 2026 already exists: ID={existing.id}")
        fp_id = existing.id
    else:
        print("Creating FY 2026...")
        fp = FiscalPeriod(
            company_key=1,
            year=2026,
            start_date=date(2026, 1, 1),
            end_date=date(2026, 12, 31),
            period_name="FY 2026",
            status="OPEN",
            locked=False,
            created_by=1
        )
        db.add(fp)
        db.commit()
        fp_id = fp.id
        print(f"✓ Created FY 2026 with ID={fp_id}")
    
    # Create fiscal settings
    existing_settings = db.query(CompanyFiscalSettings).filter(
        CompanyFiscalSettings.company_key == 1
    ).first()
    
    if existing_settings:
        print(f"Settings already exist for company 1")
        if not existing_settings.current_fiscal_period_id:
            existing_settings.current_fiscal_period_id = fp_id
            db.commit()
            print(f"✓ Updated settings with current period")
    else:
        print("Creating fiscal settings...")
        settings = CompanyFiscalSettings(
            company_key=1,
            current_fiscal_period_id=fp_id,
            fiscal_year_start_month=1,
            fiscal_year_end_month=12,
            created_by=1
        )
        db.add(settings)
        db.commit()
        print(f"✓ Created fiscal settings for company 1")
    
    # Verify
    periods = db.query(FiscalPeriod).filter(FiscalPeriod.company_key == 1).all()
    settings = db.query(CompanyFiscalSettings).filter(CompanyFiscalSettings.company_key == 1).first()
    print(f"\n✓ Verification: {len(periods)} period(s), Settings current ID: {settings.current_fiscal_period_id if settings else 'N/A'}")
    
finally:
    db.close()
