from apscheduler.schedulers.background import BackgroundScheduler

from app.db.session import SessionLocal
from app.services.fx_service import FXService

scheduler = BackgroundScheduler()

def run_revaluation():
    db = SessionLocal()
    service = FXService(db)
    service.revalue(date.today(), "EUR")  # Example

# Schedule periodic
scheduler.add_job(run_revaluation, 'cron', day='last')
scheduler.start()