# backend/app/api/v1/fx_mapping.py
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_db
from app.schemas.masters.fx_account_mapping_schema import (
    FXMappingCreate,
    FXMappingResponse
)
from app.services.fx_mapping_service import FXMappingService

router = APIRouter()


# 🔹 GET mapping
@router.get("/mapping", response_model=FXMappingResponse | None)
def get_fx_mapping(
    company_key: int,
    module: str,
    db: Session = Depends(get_db)
):
    service = FXMappingService(db)
    return service.get_mapping(company_key, module)


# 🔹 SAVE mapping
@router.post("/mapping", response_model=FXMappingResponse)
def save_fx_mapping(
    payload: FXMappingCreate,
    db: Session = Depends(get_db)
):
    service = FXMappingService(db)
    return service.save_mapping(payload.dict())