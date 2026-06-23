# backend/app/api/v1/company.py
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.api.deps import get_db
from app.core.config import settings
from sqlalchemy import text
from app.services.company_service import get_company_base_currency

router = APIRouter(prefix="/company", tags=["company"])

@router.get("/profile")
def get_company_profile(db: Session = Depends(get_db)):
    """
    Fetch company profile from company_master table.
    """
    try:
        from app.db.user_db_session import UserSessionLocal
        
        user_db = UserSessionLocal()
        try:
            result = user_db.execute(
                text(f"""
                    SELECT company_key, company_name, contact_no, email, address_key, reg_no, financial_year_start_month, default_currency, company_logo, attach_profile, created_dt, updated_date, nif_no, is_grn_approval, is_pi_approval, is_po_approval, is_prn_approval, is_rfq_approval, is_rfq_rate_approval, is_spi_approval, is_os_approval, is_pp_approval
                    FROM {settings.USER_DB_NAME}.company_master
                    LIMIT 1
                """)
            ).fetchone()
            if not result:
                raise HTTPException(status_code=404, detail="Company profile not found")
            keys = [
                "company_key", "company_name", "contact_no", "email", "address_key", "reg_no", "financial_year_start_month", "default_currency", "company_logo", "attach_profile", "created_dt", "updated_date", "nif_no", "is_grn_approval", "is_pi_approval", "is_po_approval", "is_prn_approval", "is_rfq_approval", "is_rfq_rate_approval", "is_spi_approval", "is_os_approval", "is_pp_approval"
            ]
            return dict(zip(keys, result))
        finally:
            user_db.close()
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to fetch company profile: {str(e)}")


def get_company_key_internal():
    from app.db.user_db_session import UserSessionLocal
    from app.core.config import settings

    user_db = UserSessionLocal()
    try:
        result = user_db.execute(
            text(f"""
                SELECT company_key
                FROM {settings.USER_DB_NAME}.company_master
                LIMIT 1
            """)
        ).fetchone()

        if not result:
            raise HTTPException(status_code=404, detail="Company not found")

        return result[0]

    finally:
        user_db.close()