from apscheduler.schedulers.background import BackgroundScheduler

from app.db.session import SessionLocal
from app.integrations.sales_service.client import SalesServiceClient
from app.integrations.sales_service.mapper import map_to_invoice
from app.integrations.sales_service.validator import validate_invoice
from app.services.ar_service import ARService
from app.repositories.master_repo import MasterRepo
import logging

logger = logging.getLogger(__name__)

scheduler = BackgroundScheduler()

def sync_sales():
    """Sync sales invoices from external service"""
    db = SessionLocal()
    client = SalesServiceClient()
    ar_service = ARService(db)
    try:
        invoices = client.get_invoices(since="last_sync")
        for inv in invoices:
            validate_invoice(inv)
            invoice_data = map_to_invoice(inv)
            ar_service.create_invoice(invoice_data)
        logger.info(f"Successfully synced {len(invoices)} sales invoices")
    except Exception as e:
        logger.error(f"Failed to sync sales invoices: {str(e)}")
    finally:
        db.close()

# Schedule sync to run every hour
scheduler.add_job(sync_sales, 'interval', hours=1)

if __name__ == "__main__":
    scheduler.start()
    try:
        # Keep the scheduler running
        import time
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        scheduler.shutdown()