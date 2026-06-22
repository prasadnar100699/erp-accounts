# app/utils/receipt.py
from datetime import datetime
from sqlalchemy.orm import Session

def generate_receipt_no(db: Session) -> str:
    year = datetime.now().strftime("%Y")
    from sqlalchemy import text
    count = db.execute(
        text("SELECT COUNT(*) FROM ar_receipts WHERE receipt_no LIKE :pattern"),
        {"pattern": f"REC/{year}/%"}
    ).scalar() or 0
    return f"REC/{year}/{count + 1:06d}"