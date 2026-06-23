# backend/app/repositories/fx_account_mapping_repo.py
from sqlalchemy.orm import Session
from app.models.masters.fx_account_mapping import FXAccountMapping


class FXAccountMappingRepo:

    @staticmethod
    def get_by_module(db: Session, company_key: int, module: str):
        return db.query(FXAccountMapping).filter(
            FXAccountMapping.company_key == company_key,
            FXAccountMapping.module == module
        ).first()

    @staticmethod
    def upsert(db: Session, data: dict):
        existing = db.query(FXAccountMapping).filter(
            FXAccountMapping.company_key == data["company_key"],
            FXAccountMapping.module == data["module"]
        ).first()

        if existing:
            existing.gain_account_id = data["gain_account_id"]
            existing.loss_account_id = data["loss_account_id"]
            return existing

        obj = FXAccountMapping(**data)
        db.add(obj)
        return obj