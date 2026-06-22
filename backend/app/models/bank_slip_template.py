from sqlalchemy import Column, Integer, String, TIMESTAMP
from sqlalchemy.sql import func

from app.db.base import Base


class BankSlipTemplate(Base):
    __tablename__ = "bank_slip_templates"

    id = Column(Integer, primary_key=True)

    # bank_id assigned by admin later to link template to a specific bank
    bank_id = Column(Integer, nullable=True)

    # Full module path of the slip implementation (e.g., app.services.bank_slips.bcb_slip)
    slip_module = Column(String(200), nullable=False, unique=True)

    # Sequential template number (assigned during seed, 1-7 for 7 slips)
    template_no = Column(Integer, nullable=False, unique=True)

    # Stable unique identifier for the template (e.g., template_0001)
    template_uid = Column(String(36), nullable=False, unique=True)

    created_at = Column(TIMESTAMP, server_default=func.now(), nullable=False)

    def __repr__(self) -> str:  # pragma: no cover - convenience only
        return f"<BankSlipTemplate id={self.id} bank_id={self.bank_id} module={self.slip_module} no={self.template_no} uid={self.template_uid}>"
