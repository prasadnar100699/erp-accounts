# app/models/integration/supplier.py
# NOTE: Local Supplier model has been removed since we now fetch suppliers
# directly from INVENTORY_DB_NAME.supplier_master via ExternalSupplier model

from sqlalchemy import Column, BigInteger, String, Boolean, Date, DateTime, SmallInteger, func
from sqlalchemy.orm import declarative_base

# Create a separate base for external/integration models that map to external databases
ExternalBase = declarative_base()

class ExternalSupplier(ExternalBase):
    """
    Maps to supplier_master in INVENTORY_DB_NAME database.
    This is the source of truth for supplier data.
    Uses a separate declarative base to avoid creating this table locally.
    """
    __tablename__ = "supplier_master"

    supplier_key = Column(BigInteger, primary_key=True)
    supplier_name = Column(String(255), nullable=False)
    supplier_code = Column(String(255))
    department_key = Column(BigInteger, default=0)
    abbreviation = Column(String(255), unique=True)
    supplier_type = Column(String(255), nullable=False)
    supplier_category = Column(String(255), nullable=False)
    supplier_group_key = Column(String(255), default='0')
    country_key = Column(BigInteger, nullable=False)
    state_key = Column(BigInteger, default=0)
    city_key = Column(BigInteger, default=0)
    is_multiple_branches = Column(Boolean, default=False)
    supplier_address = Column(String(255))
    tax_number = Column(String(255))
    nif_business_reg_no = Column(String(255))
    tax_id_details = Column(String(255))
    supplier_currency = Column(String(255), nullable=False)
    credit_days = Column(BigInteger, default=0)
    credit_limit = Column(BigInteger, default=0)
    contract_signed_status = Column(String(255), nullable=False)
    contract_signed_dte = Column(Date)
    expiry_date = Column(Date)
    contract_remark = Column(String(255))
    doc_type_key = Column(BigInteger, default=0)
    doc_created_date = Column(Date)
    doc_id_no = Column(String(255))
    doc_validity_date = Column(Date)
    doc_owner = Column(String(255))
    alert_days = Column(SmallInteger, default=0)
    company_key = Column(BigInteger, nullable=False)
    active_status = Column(SmallInteger, default=1)
    is_delete = Column(SmallInteger, default=0)
    created_dt = Column(DateTime, server_default=func.current_timestamp())
    updated_dt = Column(DateTime, server_default=func.current_timestamp(), onupdate=func.current_timestamp())