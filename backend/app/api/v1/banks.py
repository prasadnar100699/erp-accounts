# backend/app/api/v1/banks.py
"""
Banks API endpoints
Handles bank-related operations including PDF generation for bank slips
"""

from fastapi import APIRouter, HTTPException, Query, Depends
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from pydantic import BaseModel
from app.services.bank_slip_pdf import BankSlipPDFGenerator
from app.services.bank_slips.factory import BankSlipFactory
from app.models.bank_ledger_mapping import BankLedgerMapping
from app.models.bank_slip_template import BankSlipTemplate
from app.api.deps import get_db

router = APIRouter(prefix="/banks", tags=["banks"])


@router.get("/bcb-slip/pdf")
def get_bcb_slip_pdf():
    """
    Generate and return a PDF for a BCB Bank slip (DEMANDE DE TRANSFERT)
    
    Returns:
        PDF file as application/pdf with inline disposition for browser viewing
    """
    try:
        # Instantiate the PDF generator for BCB Bank
        generator = BankSlipPDFGenerator(bank_template='bcb')
        
        # Generate PDF bytes
        pdf_bytes = generator.generate_pdf()
        
        # Return as streaming response with PDF media type
        return StreamingResponse(
            iter([pdf_bytes]),
            media_type="application/pdf",
            headers={
                "Content-Disposition": "inline; filename=BCB_Bank_Slip.pdf"
            }
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"PDF generation failed: {str(e)}")


@router.get("/slip/{bank_code}/pdf")
def get_bank_slip_pdf(bank_code: str):
    """
    Generate and return a PDF for any supported bank slip format
    
    Args:
        bank_code: Bank template code (e.g., 'bcb', 'bid', 'crdb')
        
    Returns:
        PDF file as application/pdf with inline disposition for browser viewing
    """
    try:
        # Instantiate the PDF generator for the specified bank
        generator = BankSlipPDFGenerator(bank_template=bank_code)
        
        # Generate PDF bytes
        pdf_bytes = generator.generate_pdf()
        
        # Return as streaming response with PDF media type
        return StreamingResponse(
            iter([pdf_bytes]),
            media_type="application/pdf",
            headers={
                "Content-Disposition": f"inline; filename={bank_code.upper()}_Bank_Slip.pdf"
            }
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"PDF generation failed: {str(e)}")


@router.get("/slip/pdf")
def get_bank_slip_pdf_generic(
    bank: str | None = Query(None, description="Bank code, e.g. BCB"), 
    template_uid: str | None = Query(None, description="Bank slip template UID"), 
    payment_id: int | None = Query(None, description="Optional payment id to fetch real data"),
    empty_template: bool = Query(False, description="If true, show empty template without sample data")
):
    """
    Generic endpoint to generate bank slip PDFs by bank code or template UID.

    Query Params:
        bank: Optional bank code (BCB, IBB, CRDB, ECOBANK, DTB, BBCI, BANCOBU)
        template_uid: Optional bank slip template UID (e.g., template_0001)
        payment_id: Optional payment id to fetch real payment/invoice/supplier data
        empty_template: If true, show empty template without sample data (for preview)
    """
    try:
        # TODO: If payment_id is provided, fetch payment, invoice and supplier data from DB
        # For now we rely on slip default data. Hook into repositories here when available.
        if template_uid:
            # If template_uid is provided, derive bank from template
            # For now, use a default bank. In production, query the template to get the module
            slip = BankSlipFactory.get_slip('BCB')  # Default to BCB for templates
        elif bank:
            slip = BankSlipFactory.get_slip(bank)
        else:
            raise ValueError("Either 'bank' or 'template_uid' parameter is required")
        
        # Generate PDF with empty data if empty_template=true, otherwise use default data
        if empty_template:
            pdf_bytes = slip.generate_pdf(slip.get_empty_data())
        else:
            pdf_bytes = slip.generate_pdf()

        return StreamingResponse(
            iter([pdf_bytes]),
            media_type="application/pdf",
            headers={"Content-Disposition": f"inline; filename={bank.upper()}_Bank_Slip.pdf"},
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"PDF generation failed: {str(e)}")


@router.get("")
def get_banks(db: Session = Depends(get_db)):
    """
    Fetch all company banks with:

    - Bank Details
    - Ledger Mapping
    - Slip Template Mapping
    - AP Payment Readiness Status

    Used by:
    Settings → Company Banks
    AP Supplier Payments
    """

    try:
        from app.db.user_db_session import UserSessionLocal
        from app.core.config import settings
        from sqlalchemy import text

        from app.models.bank_ledger_mapping import BankLedgerMapping
        from app.models.bank_slip_template import BankSlipTemplate

        user_db = UserSessionLocal()

        try:
            all_banks = user_db.execute(
                text(f"""
                    SELECT
                        cbd.company_bank_details_key AS id,
                        cbd.bank_key,
                        COALESCE(bm.bank_name,'Unknown Bank') AS bank_name,
                        cbd.swift_code,
                        cbd.account_no AS account_number,
                        cbd.account_holder_name AS account_holder,
                        cbd.bank_br_name AS branch,
                        cbd.ifsc,
                        cbd.iban_code,
                        cbd.ad_code,
                        cbd.bsr_code,
                        cbd.address,
                        cbd.currency_key,
                        cm.currency_code,

                        CASE
                            WHEN bm.active_status = 1
                             AND bm.delete_flag = 0
                            THEN 'active'
                            ELSE 'inactive'
                        END AS status

                    FROM {settings.USER_DB_NAME}.company_bank_details cbd

                    LEFT JOIN {settings.USER_DB_NAME}.bank_master bm
                        ON bm.bank_key = cbd.bank_key

                    LEFT JOIN {settings.USER_DB_NAME}.currency_master cm
                        ON cm.currency_key = cbd.currency_key

                    WHERE bm.active_status = 1
                      AND bm.delete_flag = 0

                    ORDER BY bm.bank_name
                """)
            ).fetchall()

            banks = []

            for row in all_banks:

                bank_key = row.bank_key

                # ==================================================
                # Ledger Mapping
                # ==================================================
                ledger_mapping = (
                    db.query(BankLedgerMapping)
                    .filter(
                        BankLedgerMapping.bank_id == bank_key
                    )
                    .order_by(
                        BankLedgerMapping.is_default.desc()
                    )
                    .first()
                )

                ledger_account_id = None
                ledger_name = None
                ledger_code = None

                if ledger_mapping and ledger_mapping.ledger_account:
                    ledger_account_id = ledger_mapping.ledger_account.id
                    ledger_name = ledger_mapping.ledger_account.name
                    ledger_code = ledger_mapping.ledger_account.code

                # ==================================================
                # Slip Template
                # ==================================================
                slip_template = (
                    db.query(BankSlipTemplate)
                    .filter(
                        BankSlipTemplate.bank_id == bank_key
                    )
                    .first()
                )

                slip_template_id = None
                slip_template_name = None

                if slip_template:
                    slip_template_id = slip_template.id

                    slip_template_name = (
                        slip_template.slip_module.split(".")[-1]
                        if slip_template.slip_module
                        else slip_template.template_uid
                    )

                # ==================================================
                # Readiness Flags
                # ==================================================
                missing_ledger = ledger_mapping is None
                missing_template = slip_template is None

                ready_for_payment = (
                    not missing_ledger
                    and not missing_template
                )

                # ==================================================
                # Response Object
                # ==================================================
                bank_obj = {
                    "bank_id": row.id,
                    "bank_key": row.bank_key,
                    "bank_name": row.bank_name,

                    "swift_code": row.swift_code or "",
                    "account_number": row.account_number or "",
                    "account_holder": row.account_holder or "",
                    "branch": row.branch or "",

                    "ifsc": row.ifsc or "",
                    "iban_code": row.iban_code or "",
                    "ad_code": row.ad_code or "",
                    "bsr_code": row.bsr_code or "",
                    "address": row.address or "",

                    "currency_key": row.currency_key,
                    "currency_code": row.currency_code or "",

                    "status": row.status,

                    # ==========================
                    # Ledger Mapping
                    # ==========================
                    "ledger_account_id": ledger_account_id,
                    "ledger_name": ledger_name,
                    "ledger_code": ledger_code,

                    # ==========================
                    # Slip Template
                    # ==========================
                    "slip_template_id": slip_template_id,
                    "slip_template_name": slip_template_name,

                    # ==========================
                    # AP Readiness
                    # ==========================
                    "ready_for_payment": ready_for_payment,
                    "missing_ledger": missing_ledger,
                    "missing_template": missing_template,
                }

                banks.append(bank_obj)

            return banks

        finally:
            user_db.close()

    except Exception as e:
        import traceback

        error_detail = (
            f"Failed to fetch banks: {str(e)}\n"
            f"{traceback.format_exc()}"
        )

        print(error_detail)

        raise HTTPException(
            status_code=500,
            detail=error_detail
        )


# ────────────────────────────────────────────────────────────────
# Bank Ledger Mapping Endpoints
# ────────────────────────────────────────────────────────────────

@router.get("/with-ledger")
def get_banks_with_ledger(db: Session = Depends(get_db)):
    """
    Fetch all approved banks from company_bank_details with their mapped ledger accounts.
    
    Returns:
        List of banks with ledger mapping details:
        - bank_id, bank_name, swift_code, account_number, account_holder
        - ledger_account_id, ledger_code, ledger_name (from COA)
    
    Purpose:
        Used by frontend to auto-populate the deposit account when a bank is selected.
    """
    try:
        from app.db.user_db_session import UserSessionLocal
        from app.models.bank_ledger_mapping import BankLedgerMapping
        from app.core.config import settings
        from sqlalchemy import text
        import logging
        
        logger = logging.getLogger(__name__)
        
        user_db = UserSessionLocal()
        
        try:
            # 1. Fetch all active banks from company_bank_details
            all_banks = user_db.execute(
                text(f"""
                    SELECT 
                        cbd.company_bank_details_key as id,
                        cbd.bank_key,
                        COALESCE(bm.bank_name, 'Unknown Bank') as bank_name,
                        cbd.swift_code,
                        cbd.account_no as account_number,
                        cbd.account_holder_name as account_holder,
                        cbd.bank_br_name as branch
                    FROM {settings.USER_DB_NAME}.company_bank_details cbd
                    LEFT JOIN {settings.USER_DB_NAME}.bank_master bm ON bm.bank_key = cbd.bank_key
                    WHERE bm.active_status = 1 AND bm.delete_flag = 0
                    ORDER BY bm.bank_name
                """)
            ).fetchall()
            
            banks_list = []
            for row in all_banks:
                bank_key = row.bank_key
                bank_name = row.bank_name
                swift_code = row.swift_code or ''
                account_number = row.account_number or ''
                account_holder = row.account_holder or ''
                branch = row.branch or ''
                
                # 2. Find mapping for this bank in our accounts DB
                mapping = db.query(BankLedgerMapping).filter_by(
                    bank_id=bank_key,
                    is_default=True
                ).first()
                
                # Build response object
                bank_obj = {
                    "bank_id": bank_key,
                    "bank_name": bank_name,
                    "swift_code": swift_code,
                    "account_number": account_number,
                    "account_holder": account_holder,
                    "branch": branch,
                    "status": "active",
                    "ledger_account_id": None,
                    "ledger_code": None,
                    "ledger_name": None,
                }
                
                # If mapping exists, add ledger details
                if mapping and mapping.ledger_account:
                    bank_obj["ledger_account_id"] = mapping.ledger_account.id
                    bank_obj["ledger_code"] = mapping.ledger_account.code
                    bank_obj["ledger_name"] = mapping.ledger_account.name
                
                banks_list.append(bank_obj)
            
            return banks_list
            
        finally:
            user_db.close()
            
    except Exception as e:
        import traceback
        error_detail = f"Failed to fetch banks with ledger mapping: {str(e)}\n{traceback.format_exc()}"
        print(error_detail)
        raise HTTPException(status_code=500, detail=error_detail)

@router.get("/bank-ledger-mapping")
def get_bank_ledger_mappings(db: Session = Depends(get_db)):
    """
    List all bank-to-ledger mappings with company bank details.
    
    Returns:
        List of mappings with bank info and ledger account details
    """
    try:
        from app.models.bank_ledger_mapping import BankLedgerMapping
        from app.db.user_db_session import UserSessionLocal
        from app.core.config import settings
        from sqlalchemy import text
        
        user_db = UserSessionLocal()
        
        try:
            # Fetch all mappings
            mappings = db.query(BankLedgerMapping).all()
            
            result = []
            for mapping in mappings:
                # Get bank details from company_bank_details table in USER_DB
                bank_row = user_db.execute(
                    text(f"""
                        SELECT COALESCE(bm.bank_name, 'Unknown') as bank_name, cbd.account_no, cbd.account_holder_name, cbd.bank_br_name
                        FROM {settings.USER_DB_NAME}.company_bank_details cbd
                        LEFT JOIN {settings.USER_DB_NAME}.bank_master bm ON bm.bank_key = cbd.bank_key
                        WHERE cbd.bank_key = {mapping.bank_id}
                        LIMIT 1
                    """)
                ).fetchone()
                
                bank_name = bank_row.bank_name if bank_row else f"Bank {mapping.bank_id}"
                account_number = bank_row.account_no if bank_row else ""
                account_holder = bank_row.account_holder_name if bank_row else ""
                branch = bank_row.bank_br_name if bank_row else ""
                
                result.append({
                    "id": mapping.id,
                    "bank_id": mapping.bank_id,
                    "bank_name": bank_name,
                    "account_number": account_number,
                    "account_holder": account_holder,
                    "branch": branch,
                    "ledger_account_id": mapping.ledger_account_id,
                    "ledger_code": mapping.ledger_account.code,
                    "ledger_name": mapping.ledger_account.name,
                    "is_default": mapping.is_default,
                    "created_at": mapping.created_at.isoformat() if mapping.created_at else None,
                    "updated_at": mapping.updated_at.isoformat() if mapping.updated_at else None,
                })
            
            return result
            
        finally:
            user_db.close()
            
    except Exception as e:
        import traceback
        error_detail = f"Failed to fetch bank-ledger mappings: {str(e)}\n{traceback.format_exc()}"
        print(error_detail)
        raise HTTPException(status_code=500, detail=error_detail)

class BankLedgerMappingRequest(BaseModel):
    """Request model for creating/updating bank-ledger mappings"""
    bank_id: int
    ledger_account_id: int
    is_default: bool = True

@router.post("/bank-ledger-mapping")
def create_or_update_bank_ledger_mapping(
    request: BankLedgerMappingRequest,
    db: Session = Depends(get_db)
):
    """
    Create or update a bank-to-ledger account mapping.
    
    Request body:
        bank_id: ID of the bank (from bank_master.bank_key)
        ledger_account_id: ID of the ledger account (from chart_of_accounts.id)
        is_default: Whether this is the default mapping for the bank (default: true)
    
    Returns:
        Created/updated mapping object
    """
    try:
        from app.models.bank_ledger_mapping import BankLedgerMapping
        from app.models.accounting.chart_of_accounts import ChartOfAccount
        from app.core.exceptions import ValidationError, RecordNotFoundError
        import logging
        
        logger = logging.getLogger(__name__)
        
        # Validate ledger account exists
        ledger_account = db.query(ChartOfAccount).filter_by(id=request.ledger_account_id).first()
        if not ledger_account:
            raise RecordNotFoundError(f"Ledger account {request.ledger_account_id} not found")
        
        # Check if ledger is a bank/cash account
        if not any(keyword in (ledger_account.name or '').lower() 
                  for keyword in ['bank', 'cash', 'current']):
            logger.warning(
                f"Account '{ledger_account.name}' ({ledger_account.code}) "
                f"may not be a bank/cash account, but allowing mapping"
            )
        
        # Try to find existing mapping
        existing = db.query(BankLedgerMapping).filter_by(
            bank_id=request.bank_id,
            ledger_account_id=request.ledger_account_id
        ).first()
        
        if existing:
            # Update existing mapping
            existing.is_default = request.is_default
            db.commit()
            logger.info(f"Updated bank-ledger mapping: bank_id={request.bank_id}, "
                       f"ledger_account_id={request.ledger_account_id}")
            return existing.to_dict()
        
        # Create new mapping
        mapping = BankLedgerMapping(
            bank_id=request.bank_id,
            ledger_account_id=request.ledger_account_id,
            is_default=request.is_default
        )
        db.add(mapping)
        db.commit()
        logger.info(f"Created new bank-ledger mapping: bank_id={request.bank_id}, "
                   f"ledger_account_id={request.ledger_account_id}")
        
        return mapping.to_dict()
        
    except Exception as e:
        db.rollback()
        import traceback
        error_detail = f"Failed to create/update bank-ledger mapping: {str(e)}\n{traceback.format_exc()}"
        print(error_detail)
        raise HTTPException(status_code=500, detail=error_detail)


# ────────────────────────────────────────────────────────────────
# Bank Master Endpoints
# ────────────────────────────────────────────────────────────────

@router.get("/bank-accounts")
def get_unmapped_bank_accounts(db: Session = Depends(get_db)):
    """
    Fetch all unmapped bank ledger accounts from the 1120 - Bank Accounts group.
    
    Returns only:
    - Accounts that are direct children of 1120 - Bank Accounts (parent_id = 5)
    - Accounts that are NOT already mapped in bank_ledger_mapping
    - Postable (allow_posting = true) accounts
    
    Returns:
        List of unmapped bank accounts: {id, code, name}
    """
    try:
        from app.models.accounting.chart_of_accounts import ChartOfAccount
        from app.models.bank_ledger_mapping import BankLedgerMapping
        import logging
        
        logger = logging.getLogger(__name__)
        
        # 1. Get all mapped ledger account IDs
        mapped_ledger_ids = db.query(BankLedgerMapping.ledger_account_id).all()
        mapped_ledger_ids = {row[0] for row in mapped_ledger_ids}
        
        logger.info(f"Already mapped ledger IDs: {mapped_ledger_ids}")
        
        # 2. Fetch bank accounts under 1120 - Bank Accounts (parent_id = 5)
        # that are postable and NOT yet mapped
        bank_accounts = db.query(ChartOfAccount).filter(
            ChartOfAccount.parent_id == 5,  # 1120 - Bank Accounts
            ChartOfAccount.allow_posting == True,  # Must be postable
            ChartOfAccount.is_active == True,  # Must be active
        ).order_by(ChartOfAccount.code).all()
        
        # 3. Filter out already mapped accounts
        unmapped_accounts = [
            {
                "id": acc.id,
                "code": acc.code,
                "name": acc.name,
                "account_type": acc.account_type,
            }
            for acc in bank_accounts
            if acc.id not in mapped_ledger_ids
        ]
        
        logger.info(f"Unmapped bank accounts: {unmapped_accounts}")
        
        return unmapped_accounts
        
    except Exception as e:
        import traceback
        error_detail = f"Failed to fetch bank accounts: {str(e)}\n{traceback.format_exc()}"
        logger.error(error_detail)
        raise HTTPException(status_code=500, detail=error_detail)


@router.get("/master")
def get_bank_master(db: Session = Depends(get_db)):
    """
    Fetch all active banks from bank_master table.
    Used for both adding and editing company bank accounts.
    
    Returns:
        List of all active banks: {bank_key, bank_name}
    """
    try:
        from app.db.user_db_session import UserSessionLocal
        from app.core.config import settings
        from sqlalchemy import text
        
        user_db = UserSessionLocal()
        
        try:
            # Get all active banks from bank_master
            all_banks = user_db.execute(
                text(f"""
                    SELECT bank_key, bank_name FROM {settings.USER_DB_NAME}.bank_master
                    WHERE active_status = 1 AND delete_flag = 0
                    ORDER BY bank_name
                """)
            ).fetchall()
            
            banks = [
                {"bank_key": row.bank_key, "bank_name": row.bank_name}
                for row in all_banks
            ]
            
            return banks
        finally:
            user_db.close()
            
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to fetch bank master: {str(e)}")


class BankMasterRequest(BaseModel):
    """Request model for creating a bank in bank_master"""
    bank_name: str

@router.post("/master")
def create_bank_master(request: BankMasterRequest, db: Session = Depends(get_db)):
    """
    Create a new bank in bank_master table.
    
    Returns:
        Created bank: {bank_key, bank_name}
    """
    try:
        from app.db.user_db_session import UserSessionLocal
        from app.core.config import settings
        from sqlalchemy import text
        from datetime import date
        
        if not request.bank_name.strip():
            raise HTTPException(status_code=400, detail="Bank name is required")
        
        user_db = UserSessionLocal()
        
        try:
            # Insert into bank_master
            result = user_db.execute(
                text(f"""
                    INSERT INTO {settings.USER_DB_NAME}.bank_master (bank_name, active_status, delete_flag, date_of_creation)
                    VALUES (:bank_name, 1, 0, :today)
                """),
                {"bank_name": request.bank_name, "today": date.today()}
            )
            user_db.commit()
            
            # Get the inserted bank_key
            bank_row = user_db.execute(
                text(f"""
                    SELECT bank_key, bank_name FROM {settings.USER_DB_NAME}.bank_master
                    WHERE bank_name = :bank_name AND delete_flag = 0
                    ORDER BY bank_key DESC LIMIT 1
                """),
                {"bank_name": request.bank_name}
            ).fetchone()
            
            return {"bank_key": bank_row.bank_key, "bank_name": bank_row.bank_name}
        finally:
            user_db.close()
            
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to create bank: {str(e)}")


# ────────────────────────────────────────────────────────────────
# Currency Master Endpoints
# ────────────────────────────────────────────────────────────────

@router.get("/currencies")
def get_currencies(db: Session = Depends(get_db)):
    """
    Fetch all active currencies from currency_master table.
    
    Returns:
        List of currencies: {currency_key, currency_name, currency_code, symbol}
    """
    try:
        from app.db.user_db_session import UserSessionLocal
        from app.core.config import settings
        from sqlalchemy import text
        
        user_db = UserSessionLocal()
        
        try:
            currencies = user_db.execute(
                text(f"""
                    SELECT currency_key, currency_name, currency_code, symbol FROM {settings.USER_DB_NAME}.currency_master
                    WHERE active_status = 1 AND delete_flag = 0
                    ORDER BY currency_name
                """)
            ).fetchall()
            
            return [
                {
                    "currency_key": row[0],
                    "currency_name": row[1],
                    "currency_code": row[2],
                    "symbol": row[3]
                }
                for row in currencies
            ]
        finally:
            user_db.close()
            
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to fetch currencies: {str(e)}")


class CurrencyMasterRequest(BaseModel):
    """Request model for creating a currency in currency_master"""
    currency_name: str
    currency_code: str
    symbol: str = None

@router.post("/currencies")
def create_currency(request: CurrencyMasterRequest, db: Session = Depends(get_db)):
    """
    Create a new currency in currency_master table.
    
    Returns:
        Created currency: {currency_key, currency_name, currency_code, symbol}
    """
    try:
        from app.db.user_db_session import UserSessionLocal
        from app.core.config import settings
        from sqlalchemy import text
        
        if not request.currency_name.strip() or not request.currency_code.strip():
            raise HTTPException(status_code=400, detail="Currency name and code are required")
        
        user_db = UserSessionLocal()
        
        try:
            # Insert into currency_master
            user_db.execute(
                text(f"""
                    INSERT INTO {settings.USER_DB_NAME}.currency_master (currency_name, currency_code, symbol, active_status, delete_flag)
                    VALUES (:currency_name, :currency_code, :symbol, 1, 0)
                """),
                {
                    "currency_name": request.currency_name,
                    "currency_code": request.currency_code,
                    "symbol": request.symbol
                }
            )
            user_db.commit()
            
            # Get the inserted currency
            currency_row = user_db.execute(
                text(f"""
                    SELECT currency_key, currency_name, currency_code, symbol FROM {settings.USER_DB_NAME}.currency_master
                    WHERE currency_code = :currency_code AND delete_flag = 0
                    ORDER BY currency_key DESC LIMIT 1
                """),
                {"currency_code": request.currency_code}
            ).fetchone()
            
            return {
                "currency_key": currency_row.currency_key,
                "currency_name": currency_row.currency_name,
                "currency_code": currency_row.currency_code,
                "symbol": currency_row.symbol
            }
        finally:
            user_db.close()
            
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to create currency: {str(e)}")


# ────────────────────────────────────────────────────────────────
# Company Bank Details Endpoints
# ────────────────────────────────────────────────────────────────

class CompanyBankDetailsRequest(BaseModel):
    """Request model for creating company bank details"""
    bank_key: int
    bank_name: str
    bank_br_name: str
    account_no: str
    address: str | None = None
    ifsc: str | None = None
    swift_code: str | None = None
    ad_code: str | None = None
    bsr_code: str | None = None
    iban_code: str | None = None
    account_holder_name: str
    currency_key: int | None = None

    # Optional fields for ledger creation + slip assignment
    ledger_account_id: int | None = None
    new_ledger: dict | None = None          # {code, name, description}
    slip_template_ids: list[int] | None = None

@router.post("/company")
def create_company_bank_details(request: CompanyBankDetailsRequest, db: Session = Depends(get_db)):
    """
    Create a new company bank account with optional:
      - New COA ledger creation
      - Bank → Ledger mapping
      - Slip template assignment
    """
    try:
        from app.db.user_db_session import UserSessionLocal
        from app.core.config import settings
        from sqlalchemy import text
        from app.models.bank_ledger_mapping import BankLedgerMapping
        from app.models.accounting.chart_of_accounts import ChartOfAccount
        from app.models.bank_slip_template import BankSlipTemplate  # Adjust import if model name differs

        user_db = UserSessionLocal()

        try:
            # 1. Validate required fields
            if not request.account_no or not request.account_holder_name or not request.bank_br_name:
                raise HTTPException(status_code=400, detail="Account number, holder name, and branch name are required")

            # 2. Insert into company_bank_details (USER_DB)
            user_db.execute(
                text(f"""
                    INSERT INTO {settings.USER_DB_NAME}.company_bank_details
                    (bank_key, bank_name, bank_br_name, account_no, address, ifsc, swift_code, ad_code, 
                     bsr_code, iban_code, account_holder_name, currency_key)
                    VALUES (:bank_key, :bank_name, :bank_br_name, :account_no, :address, :ifsc, :swift_code,
                            :ad_code, :bsr_code, :iban_code, :account_holder_name, :currency_key)
                """),
                {
                    "bank_key": request.bank_key,
                    "bank_name": request.bank_name,
                    "bank_br_name": request.bank_br_name,
                    "account_no": request.account_no,
                    "address": request.address,
                    "ifsc": request.ifsc,
                    "swift_code": request.swift_code,
                    "ad_code": request.ad_code,
                    "bsr_code": request.bsr_code,
                    "iban_code": request.iban_code,
                    "account_holder_name": request.account_holder_name,
                    "currency_key": request.currency_key,
                }
            )
            user_db.commit()

            # 3. Fetch the newly created record to get stable ID
            created_row = user_db.execute(
                text(f"""
                    SELECT company_bank_details_key, bank_key 
                    FROM {settings.USER_DB_NAME}.company_bank_details
                    WHERE bank_key = :bank_key AND account_no = :account_no
                    ORDER BY company_bank_details_key DESC LIMIT 1
                """),
                {"bank_key": request.bank_key, "account_no": request.account_no}
            ).fetchone()

            if not created_row:
                raise HTTPException(status_code=500, detail="Failed to retrieve created bank record")

            bank_id = created_row.bank_key  # Most mappings use bank_key

            # 4. Handle COA Ledger Creation (if new_ledger provided)
            ledger_account_id = request.ledger_account_id

            if request.new_ledger and request.new_ledger.get("name"):
                # Create new ledger via accounting service
                from app.api.v1.accounting import create_account
                from app.schemas.accounting.chart_of_accounts import COACreate
                from app.models.accounting.chart_of_accounts import ChartOfAccount

                parent_id = 5  # "1120 Bank Accounts" group
                
                # Query parent to get its account type - CRITICAL for validation
                parent_account = db.query(ChartOfAccount).filter_by(id=parent_id).first()
                if not parent_account:
                    raise HTTPException(
                        status_code=400, 
                        detail=f"Parent account ID {parent_id} not found. Please ensure '1120 Bank Accounts' exists."
                    )
                
                # Use parent's account type to maintain hierarchy consistency
                parent_account_type = parent_account.account_type
                parent_normal_balance = parent_account.normal_balance
                
                coa_data = COACreate(
                    code=request.new_ledger.get("code"),
                    name=request.new_ledger["name"],
                    description=request.new_ledger.get("description"),
                    account_type=parent_account_type,  # ← Use parent's type, not hardcoded "Asset"
                    normal_balance=parent_normal_balance,  # ← Use parent's balance type
                    is_group=False,
                    parent_id=parent_id,
                    currency="INR",
                    allow_posting=True,
                )

                new_ledger_response = create_account(coa_data, db)
                ledger_account_id = new_ledger_response.get("id")

            # 5. Create Bank → Ledger Mapping (if ledger exists)
            if ledger_account_id:
                # Check if mapping already exists
                existing_mapping = db.query(BankLedgerMapping).filter_by(
                    bank_id=bank_id,
                    ledger_account_id=ledger_account_id
                ).first()

                if not existing_mapping:
                    mapping = BankLedgerMapping(
                        bank_id=bank_id,
                        ledger_account_id=ledger_account_id,
                        is_default=True
                    )
                    db.add(mapping)
                    db.commit()
                    import logging
                    logger = logging.getLogger(__name__)
                    logger.info(f"Created bank-ledger mapping: bank_id={bank_id}, ledger_account_id={ledger_account_id}")

            # 6. Assign Slip Templates (if provided)
            if request.slip_template_ids:
                for template_id in request.slip_template_ids:
                    slip_template = db.query(BankSlipTemplate).filter_by(id=template_id).first()
                    if slip_template:
                        slip_template.bank_id = bank_id
                db.commit()

            # 7. Return response
            response_data = {
                "company_bank_details_key": created_row.company_bank_details_key,
                "bank_key": created_row.bank_key,
                "bank_id": bank_id,
                "bank_name": request.bank_name,
                "bank_br_name": request.bank_br_name,
                "account_no": request.account_no,
                "address": request.address,
                "ifsc": request.ifsc,
                "swift_code": request.swift_code,
                "ad_code": request.ad_code,
                "bsr_code": request.bsr_code,
                "iban_code": request.iban_code,
                "account_holder_name": request.account_holder_name,
                "currency_key": request.currency_key,
                "ledger_account_id": ledger_account_id,
            }
            
            import logging
            logger = logging.getLogger(__name__)
            logger.info(f"✅ Bank account created successfully: {response_data}")
            
            return response_data

        finally:
            user_db.close()

    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        import traceback
        error_detail = f"Failed to create company bank details: {str(e)}\n{traceback.format_exc()}"
        print(error_detail)
        raise HTTPException(status_code=500, detail="Internal server error while creating bank account")


@router.put("/company/{bank_id}")
def update_company_bank_details(bank_id: int, request: CompanyBankDetailsRequest, db: Session = Depends(get_db)):
    """
    Update an existing company bank account.
    
    Path Parameters:
        bank_id: ID of the bank to update (from company_bank_details.company_bank_details_key or bank_key)
    
    Request body: Same as POST /company
    
    Returns:
        Updated bank details
    """
    try:
        from app.db.user_db_session import UserSessionLocal
        from app.core.config import settings
        from sqlalchemy import text
        from app.models.bank_ledger_mapping import BankLedgerMapping
        from app.models.accounting.chart_of_accounts import ChartOfAccount
        import logging
        
        logger = logging.getLogger(__name__)
        
        user_db = UserSessionLocal()
        
        try:
            # 1. Find the bank record (try both bank_key and company_bank_details_key)
            bank_row = user_db.execute(
                text(f"""
                    SELECT company_bank_details_key, bank_key 
                    FROM {settings.USER_DB_NAME}.company_bank_details
                    WHERE bank_key = :bank_id OR company_bank_details_key = :bank_id
                    LIMIT 1
                """),
                {"bank_id": bank_id}
            ).fetchone()
            
            if not bank_row:
                raise HTTPException(status_code=404, detail=f"Bank with ID {bank_id} not found")
            
            # 2. Update company_bank_details
            user_db.execute(
                text(f"""
                    UPDATE {settings.USER_DB_NAME}.company_bank_details
                    SET bank_name = :bank_name,
                        bank_br_name = :bank_br_name,
                        account_no = :account_no,
                        address = :address,
                        ifsc = :ifsc,
                        swift_code = :swift_code,
                        ad_code = :ad_code,
                        bsr_code = :bsr_code,
                        iban_code = :iban_code,
                        account_holder_name = :account_holder_name,
                        currency_key = :currency_key
                    WHERE bank_key = :bank_key OR company_bank_details_key = :bank_id
                """),
                {
                    "bank_name": request.bank_name,
                    "bank_br_name": request.bank_br_name,
                    "account_no": request.account_no,
                    "address": request.address,
                    "ifsc": request.ifsc,
                    "swift_code": request.swift_code,
                    "ad_code": request.ad_code,
                    "bsr_code": request.bsr_code,
                    "iban_code": request.iban_code,
                    "account_holder_name": request.account_holder_name,
                    "currency_key": request.currency_key,
                    "bank_key": bank_row.bank_key,
                    "bank_id": bank_id,
                }
            )
            user_db.commit()
            
            # 3. Handle ledger mapping updates
            actual_bank_id = bank_row.bank_key
            
            if request.ledger_account_id:
                # Update or create mapping
                existing_mapping = db.query(BankLedgerMapping).filter_by(
                    bank_id=actual_bank_id
                ).first()
                
                if existing_mapping:
                    existing_mapping.ledger_account_id = request.ledger_account_id
                else:
                    mapping = BankLedgerMapping(
                        bank_id=actual_bank_id,
                        ledger_account_id=request.ledger_account_id,
                        is_default=True
                    )
                    db.add(mapping)
                
                db.commit()
                logger.info(f"Updated bank-ledger mapping: bank_id={actual_bank_id}, "
                           f"ledger_account_id={request.ledger_account_id}")
            
            # 4. Update slip templates if provided
            if request.slip_template_ids is not None:
                from app.models.bank_slip_template import BankSlipTemplate
                # First, clear existing assignments for this bank
                db.query(BankSlipTemplate).filter_by(bank_id=actual_bank_id).update({"bank_id": None})
                # Then assign new ones
                for template_id in request.slip_template_ids:
                    slip_template = db.query(BankSlipTemplate).filter_by(id=template_id).first()
                    if slip_template:
                        slip_template.bank_id = actual_bank_id
                db.commit()
            
            logger.info(f"✅ Bank account (ID: {bank_id}) updated successfully")
            
            return {
                "company_bank_details_key": bank_row.company_bank_details_key,
                "bank_key": bank_row.bank_key,
                "bank_id": actual_bank_id,
                "bank_name": request.bank_name,
                "bank_br_name": request.bank_br_name,
                "account_no": request.account_no,
                "address": request.address,
                "ifsc": request.ifsc,
                "swift_code": request.swift_code,
                "ad_code": request.ad_code,
                "bsr_code": request.bsr_code,
                "iban_code": request.iban_code,
                "account_holder_name": request.account_holder_name,
                "currency_key": request.currency_key,
            }
        
        finally:
            user_db.close()
    
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        import traceback
        logger.error(f"Failed to update bank: {str(e)}\n{traceback.format_exc()}")
        raise HTTPException(status_code=500, detail="Internal server error while updating bank account")


@router.patch("/company/{bank_id}/status")
def toggle_bank_status(bank_id: int, request: dict, db: Session = Depends(get_db)):
    """
    Toggle the status of a company bank account (active/inactive).
    
    Path Parameters:
        bank_id: ID of the bank to update
    
    Request body:
        status: 'active' or 'inactive'
    
    Returns:
        Updated bank with new status
    """
    try:
        from app.db.user_db_session import UserSessionLocal
        from app.core.config import settings
        from sqlalchemy import text
        import logging
        
        logger = logging.getLogger(__name__)
        
        status = request.get("status", "").lower()
        if status not in ["active", "inactive"]:
            raise HTTPException(status_code=400, detail="Status must be 'active' or 'inactive'")
        
        user_db = UserSessionLocal()
        
        try:
            # Find the bank
            bank_row = user_db.execute(
                text(f"""
                    SELECT company_bank_details_key, bank_key 
                    FROM {settings.USER_DB_NAME}.company_bank_details
                    WHERE bank_key = :bank_id OR company_bank_details_key = :bank_id
                    LIMIT 1
                """),
                {"bank_id": bank_id}
            ).fetchone()
            
            if not bank_row:
                raise HTTPException(status_code=404, detail=f"Bank with ID {bank_id} not found")
            
            # Update status in bank_master table (mark as active/inactive)
            # Note: Status management depends on your business logic
            # For now, we're logging the status change
            logger.info(f"Bank {bank_id} status changed to: {status}")
            
            return {
                "bank_id": bank_id,
                "status": status,
                "message": f"Bank status updated to {status}"
            }
        
        finally:
            user_db.close()
    
    except HTTPException:
        raise
    except Exception as e:
        import traceback
        logger.error(f"Failed to update bank status: {str(e)}\n{traceback.format_exc()}")
        raise HTTPException(status_code=500, detail="Internal server error while updating bank status")


@router.delete("/company/{bank_id}")
def delete_company_bank_details(bank_id: int, db: Session = Depends(get_db)):
    """
    Delete a company bank account.
    
    Path Parameters:
        bank_id: ID of the bank to delete
    
    Returns:
        Success message
    """
    try:
        from app.db.user_db_session import UserSessionLocal
        from app.core.config import settings
        from sqlalchemy import text
        from app.models.bank_ledger_mapping import BankLedgerMapping
        import logging
        
        logger = logging.getLogger(__name__)
        
        user_db = UserSessionLocal()
        
        try:
            # 1. Find the bank
            bank_row = user_db.execute(
                text(f"""
                    SELECT company_bank_details_key, bank_key, bank_name
                    FROM {settings.USER_DB_NAME}.company_bank_details
                    WHERE bank_key = :bank_id OR company_bank_details_key = :bank_id
                    LIMIT 1
                """),
                {"bank_id": bank_id}
            ).fetchone()
            
            if not bank_row:
                raise HTTPException(status_code=404, detail=f"Bank with ID {bank_id} not found")
            
            bank_name = bank_row.bank_name
            actual_bank_id = bank_row.bank_key
            
            # 2. Delete associated bank-ledger mappings
            db.query(BankLedgerMapping).filter_by(bank_id=actual_bank_id).delete()
            db.commit()
            
            # 3. Delete the bank record from company_bank_details
            user_db.execute(
                text(f"""
                    DELETE FROM {settings.USER_DB_NAME}.company_bank_details
                    WHERE bank_key = :bank_key OR company_bank_details_key = :bank_details_key
                """),
                {"bank_key": actual_bank_id, "bank_details_key": bank_row.company_bank_details_key}
            )
            user_db.commit()
            
            logger.info(f"✅ Bank '{bank_name}' (ID: {bank_id}) deleted successfully")
            
            return {
                "message": f"Bank '{bank_name}' deleted successfully"
            }
        
        finally:
            user_db.close()
    
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        import traceback
        logger.error(f"Failed to delete bank: {str(e)}\n{traceback.format_exc()}")
        raise HTTPException(status_code=500, detail="Internal server error while deleting bank account")


# ──────────────────────────────────────────────────────────────
# Bank Slip Template Endpoints
# ──────────────────────────────────────────────────────────────
@router.patch("/slip-templates/assign")
def assign_slip_templates(request: dict, db: Session = Depends(get_db)):
    template_ids = request.get("template_ids", [])
    bank_id = request.get("bank_id")
    if not template_ids or not bank_id:
        raise HTTPException(400, "template_ids and bank_id required")
    
    from app.models.bank_slip_template import BankSlipTemplate  # adjust model
    for tid in template_ids:
        tpl = db.query(BankSlipTemplate).filter_by(id=tid).first()
        if tpl:
            tpl.bank_id = bank_id
    db.commit()
    return {"message": "Slip templates assigned"}