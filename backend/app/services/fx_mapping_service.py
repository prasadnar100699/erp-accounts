# backend/app/services/fx_mapping_service.py
from sqlalchemy.orm import Session
from app.repositories.fx_account_mapping_repo import FXAccountMappingRepo


class FXMappingService:

    def __init__(self, db: Session):
        self.db = db

    def get_mapping(self, company_key: int, module: str):
        mapping = FXAccountMappingRepo.get_by_module(
            self.db, company_key, module
        )

        if not mapping:
            return None

        return mapping

    def save_mapping(self, data: dict):
        obj = FXAccountMappingRepo.upsert(self.db, data)
        self.db.commit()
        self.db.refresh(obj)
        return obj