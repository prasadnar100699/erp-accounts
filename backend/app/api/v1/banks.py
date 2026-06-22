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
    Fetch all approved banks from the company_bank_details table.
    
    Returns:
        List of company-approved bank objects with their details
    """
    try:
        from app.db.user_db_session import UserSessionLocal
        from app.core.config import settings
        from sqlalchemy import text
        
        user_db = UserSessionLocal()
        
        try:
            all_banks = user_db.execute(
                text(f"""
                    SELECT 
                        cbd.company_bank_details_key as id,
                        cbd.bank_key,
                        COALESCE(bm.bank_name, 'Unknown Bank') as bank_name,
                        cbd.swift_code,
                        cbd.account_no as account_number,
                        cbd.account_holder_name as account_holder,
                        cbd.bank_br_name as branch,
                        CASE WHEN bm.active_status = 1 AND bm.delete_flag = 0 THEN 'active' ELSE 'inactive' END as status
                    FROM {settings.USER_DB_NAME}.company_bank_details cbd
                    LEFT JOIN {settings.USER_DB_NAME}.bank_master bm ON bm.bank_key = cbd.bank_key
                    WHERE bm.active_status = 1 AND bm.delete_flag = 0
                    ORDER BY bm.bank_name
                """)
            ).fetchall()
            
            banks = []
            for row in all_banks:
                bank_obj = {
                    "bank_id": row.bank_key,
                    "bank_name": row.bank_name,
                    "swift_code": row.swift_code or '',
                    "account_number": row.account_number or '',
                    "account_holder": row.account_holder or '',
                    "branch": row.branch or '',
                    "status": row.status
                }
                banks.append(bank_obj)
            
            return banks
        finally:
            user_db.close()
            
    except Exception as e:
        import traceback
        error_detail = f"Failed to fetch banks from company_bank_details: {str(e)}\n{traceback.format_exc()}"
        print(error_detail)
        raise HTTPException(status_code=500, detail=error_detail)


@router.get("/list")
def list_banks():
    """
    Get list of supported banks with their templates and capabilities
    
    Returns:
        List of bank objects with their configuration
    """
    banks = [
        {
            "id": 1,
            "name": "BCB Bank",
            "full_name": "Banque de la Republique du Burundi",
            "code": "bcb",
            "swift_code": "BRWBFR",
            "country": "Burundi",
            "template": "bcb",
            "supports_slip": True,
            "slip_format": "DEMANDE DE TRANSFERT",
            "is_active": True
        },
        {
            "id": 2,
            "name": "BID Bank",
            "full_name": "Banque Immobilière du Burundi",
            "code": "bid",
            "swift_code": "BIDBFR",
            "country": "Burundi",
            "template": "bid",
            "supports_slip": False,  # Not yet implemented
            "slip_format": None,
            "is_active": True
        },
        {
            "id": 3,
            "name": "CRDB Bank",
            "full_name": "Commercial and Development Bank",
            "code": "crdb",
            "swift_code": "CRDBFR",
            "country": "Burundi",
            "template": "crdb",
            "supports_slip": False,  # Not yet implemented
            "slip_format": None,
            "is_active": True
        }
    ]
    
    return {"banks": banks}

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