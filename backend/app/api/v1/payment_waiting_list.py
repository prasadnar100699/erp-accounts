from fastapi import APIRouter, Depends

from sqlalchemy.orm import Session
from sqlalchemy import text
from app.db.purchase_db_session import get_purchase_db
from app.core.config import settings

router = APIRouter(prefix="/payment-waiting-list", tags=["payment-waiting-list"])


@router.get("/", response_model=list[dict])
def list_payment_waiting_list(db: Session = Depends(get_purchase_db)):
    # Use raw SQL to fetch all rows from payment_waiting_list and join supplier_master to get supplier_name
    query = text(f"""
        SELECT pw.*, sm.supplier_name
        FROM {settings.INVENTORY_DB_NAME}.payment_waiting_list pw
        LEFT JOIN {settings.INVENTORY_DB_NAME}.supplier_master sm
        ON pw.supplier_key = sm.supplier_key
    """)
    result = db.execute(query)
    rows = result.fetchall()
    columns = result.keys()
    return [dict(zip(columns, row)) for row in rows]
