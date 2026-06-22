# Add this new file: app/models/integration/sales_client_master.py
from sqlalchemy import Column, BigInteger, SmallInteger, String, Float, Boolean
from app.db.base import Base

class SalesClientMaster(Base):
    __tablename__ = "client_master"

    client_id = Column(BigInteger, primary_key=True, autoincrement=True)
    active_status = Column(SmallInteger)
    cdp_approval = Column(String(255))
    city_id = Column(BigInteger)
    client_address = Column(String(255))
    client_grp_id = Column(BigInteger)
    client_name = Column(String(255))
    client_type = Column(String(255))
    company_key = Column(BigInteger, nullable=False)
    country_id = Column(BigInteger)
    credit_limit = Column(String(255))
    credit_period = Column(String(255))
    department_id = Column(String(225))
    discount_type_value = Column(String(255))
    discount_value = Column(Float)
    district_id = Column(BigInteger)
    discount_details = Column(Boolean)
    nif_no = Column(String(255))
    overdue_credit_alert = Column(String(255))
    payment_mode = Column(String(255))
    pin_code = Column(String(255))
    state_id = Column(BigInteger)
    user_id = Column(BigInteger)
    district_name = Column(String(255))
    credit_amount = Column(String(255))