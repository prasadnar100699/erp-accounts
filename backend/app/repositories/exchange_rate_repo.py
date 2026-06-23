# backend/app/repositories/exchange_rate_repo.py
from sqlalchemy.orm import Session
from sqlalchemy import and_
from datetime import date
from typing import List, Optional

from app.models.masters.exchange_rate import ExchangeRate


class ExchangeRateRepository:

    # 🔹 Get exact rate for a date
    @staticmethod
    def get_rate(
        db: Session,
        currency_code: str,
        rate_date: date
    ) -> Optional[ExchangeRate]:

        return (
            db.query(ExchangeRate)
            .filter(
                ExchangeRate.currency_code == currency_code,
                ExchangeRate.rate_date == rate_date
            )
            .first()
        )

    # 🔹 Get latest available rate <= given date (IMPORTANT for fallback)
    @staticmethod
    def get_latest_rate(
        db: Session,
        currency_code: str,
        rate_date: date
    ) -> Optional[ExchangeRate]:

        return (
            db.query(ExchangeRate)
            .filter(
                ExchangeRate.currency_code == currency_code,
                ExchangeRate.rate_date <= rate_date
            )
            .order_by(ExchangeRate.rate_date.desc())
            .first()
        )

    # 🔹 Insert new rate
    @staticmethod
    def create_rate(
        db: Session,
        currency_code: str,
        rate: float,
        rate_date: date,
        source: str = "API"
    ) -> ExchangeRate:

        new_rate = ExchangeRate(
            currency_code=currency_code,
            rate=rate,
            rate_date=rate_date,
            source=source
        )

        db.add(new_rate)
        db.commit()
        db.refresh(new_rate)

        return new_rate

    # 🔹 Bulk insert (for cron job)
    @staticmethod
    def bulk_insert(
        db: Session,
        rates: List[dict]
    ) -> List[ExchangeRate]:

        objects = [
            ExchangeRate(
                currency_code=r["currency_code"],
                rate=r["rate"],
                rate_date=r["rate_date"],
                source=r.get("source", "API")
            )
            for r in rates
        ]

        db.bulk_save_objects(objects)
        db.commit()

        return objects

    # 🔹 Upsert (avoid duplicate for same date)
    @staticmethod
    def upsert_rate(
        db: Session,
        currency_code: str,
        rate: float,
        rate_date: date,
        source: str = "API"
    ) -> ExchangeRate:

        existing = (
            db.query(ExchangeRate)
            .filter(
                ExchangeRate.currency_code == currency_code,
                ExchangeRate.rate_date == rate_date
            )
            .first()
        )

        if existing:
            existing.rate = rate
            existing.source = source
            db.commit()
            db.refresh(existing)
            return existing

        return ExchangeRateRepository.create_rate(
            db, currency_code, rate, rate_date, source
        )

    # 🔹 Get rates range (for reports)
    @staticmethod
    def get_rates_between(
        db: Session,
        currency_code: str,
        from_date: date,
        to_date: date
    ) -> List[ExchangeRate]:

        return (
            db.query(ExchangeRate)
            .filter(
                ExchangeRate.currency_code == currency_code,
                ExchangeRate.rate_date.between(from_date, to_date)
            )
            .order_by(ExchangeRate.rate_date.asc())
            .all()
        )

    # 🔹 Delete rate (rare use)
    @staticmethod
    def delete_rate(
        db: Session,
        currency_code: str,
        rate_date: date
    ) -> bool:

        record = (
            db.query(ExchangeRate)
            .filter(
                ExchangeRate.currency_code == currency_code,
                ExchangeRate.rate_date == rate_date
            )
            .first()
        )

        if not record:
            return False

        db.delete(record)
        db.commit()
        return True