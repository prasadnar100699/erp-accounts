# backend/app/api/v1/bank_slip_templates.py
"""
Bank Slip Templates API endpoints
Handles bank slip template management and bank-template assignments
"""

from fastapi import APIRouter, HTTPException, Depends, Body
from sqlalchemy.orm import Session
from pydantic import BaseModel
from app.models.bank_slip_template import BankSlipTemplate
from app.api.deps import get_db

router = APIRouter(prefix="/bank-slip-templates", tags=["bank-slip-templates"])


class BankSlipTemplateResponse(BaseModel):
    id: int
    slip_module: str
    template_no: int
    template_uid: str
    bank_id: int | None

    class Config:
        from_attributes = True


class AssignBankRequest(BaseModel):
    bank_id: int | None = None


@router.get("")
def get_templates(db: Session = Depends(get_db)):
    """
    Fetch all bank slip templates with their current bank assignments.
    
    Returns:
        List of template objects with id, slip_module, template_no, template_uid, bank_id
    """
    try:
        templates = db.query(BankSlipTemplate).order_by(BankSlipTemplate.template_no).all()
        
        return [
            BankSlipTemplateResponse(
                id=tpl.id,
                slip_module=tpl.slip_module,
                template_no=tpl.template_no,
                template_uid=tpl.template_uid,
                bank_id=tpl.bank_id,
            )
            for tpl in templates
        ]
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to fetch templates: {str(e)}")


@router.get("/{template_id}")
def get_template(template_id: int, db: Session = Depends(get_db)):
    """
    Get a specific bank slip template by ID.
    
    Args:
        template_id: ID of the template
        
    Returns:
        Template object
    """
    try:
        template = db.query(BankSlipTemplate).filter(
            BankSlipTemplate.id == template_id
        ).first()
        
        if not template:
            raise HTTPException(status_code=404, detail=f"Template {template_id} not found")
        
        return BankSlipTemplateResponse(
            id=template.id,
            slip_module=template.slip_module,
            template_no=template.template_no,
            template_uid=template.template_uid,
            bank_id=template.bank_id,
        )
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to fetch template: {str(e)}")


@router.patch("/{template_id}/assign-bank")
def assign_bank_to_template(
    template_id: int,
    request_data: AssignBankRequest = Body(...),
    db: Session = Depends(get_db)
):
    """
    Assign a bank to a slip template.
    
    Args:
        template_id: ID of the template (path parameter)
        request_data: Request body with bank_id
        db: Database session
        
    Returns:
        Updated template object
    """
    try:
        template = db.query(BankSlipTemplate).filter(
            BankSlipTemplate.id == template_id
        ).first()
        
        if not template:
            raise HTTPException(status_code=404, detail=f"Template {template_id} not found")
        
        # Update the bank_id
        template.bank_id = request_data.bank_id
        db.add(template)
        db.commit()
        db.refresh(template)
        
        return BankSlipTemplateResponse(
            id=template.id,
            slip_module=template.slip_module,
            template_no=template.template_no,
            template_uid=template.template_uid,
            bank_id=template.bank_id,
        )
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Failed to assign bank: {str(e)}")
