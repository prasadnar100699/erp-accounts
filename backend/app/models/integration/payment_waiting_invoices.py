from sqlalchemy import Column, Integer, String, Date, Numeric, BigInteger, Boolean, Text
from app.db.base import Base


class PaymentWaitingInvoice(Base):
    __tablename__ = "payment_waiting_list"
    __table_args__ = {"extend_existing": True}

    payment_waiting_id = Column(BigInteger, primary_key=True, index=True)
    invoice_number = Column(String(255), nullable=True)
    invoice_date = Column(Date, nullable=True)
    supplier_key = Column(BigInteger, nullable=True, index=True)
    status = Column(String(50), nullable=True)
    total_amount = Column(Numeric(19, 2), nullable=True)
    amount_need_to_pay = Column(Numeric(19, 2), nullable=True)
    partial_paid_amount = Column(Numeric(19, 2), nullable=True)
    credit_amount = Column(Numeric(19, 2), nullable=True)
    payment_terms = Column(String(255), nullable=True)
    against_type = Column(String(50), nullable=True)
    remark = Column(Text, nullable=True)
    deleted = Column(Boolean, nullable=True, default=False)
