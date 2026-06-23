# backend/app/schemas/masters/fx_account_mapping_schema.py
from pydantic import BaseModel
from typing import Optional


class FXMappingBase(BaseModel):
    company_key: int
    module: str
    gain_account_id: int
    loss_account_id: int


class FXMappingCreate(FXMappingBase):
    pass


class FXMappingResponse(FXMappingBase):
    id: int

    class Config:
        from_attributes = True