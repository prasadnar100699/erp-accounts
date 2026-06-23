# backend/app/tasks/run_full_sync.py
#!/usr/bin/env python3
"""
Standalone Full Sync Task for Cron - Enhanced Logging
"""

import os
import sys
import logging
from datetime import datetime

sys.path.insert(0, "/var/www/html/alchem-accounts/development/backend")

from app.db.session import get_db
from app.api.v1.accounting import full_sync

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(levelname)s - %(message)s',
    handlers=[
        logging.FileHandler("/var/www/html/alchem-accounts/development/logs/full_sync.log", mode='a'),
        logging.StreamHandler(sys.stdout)
    ]
)
logger = logging.getLogger(__name__)

def main():
    logger.info("=" * 90)
    logger.info(f"FULL SYNC STARTED at {datetime.now()}")
    logger.info("=" * 90)

    db = None
    try:
        db = next(get_db())
        logger.info("✅ Database session obtained successfully")

        result = full_sync(db=db)

        logger.info("🎉 Full Sync Completed Successfully")

        if isinstance(result, dict):
            logger.info(f"Status                  : {result.get('status')}")
            logger.info(f"AR Summary              : {result.get('ar_summary')}")
            logger.info(f"AP Summary              : {result.get('ap_summary')}")
            logger.info(f"Total GL Posted         : {result.get('total_gl_posted', 0)}")
            logger.info(f"New Customer Accounts   : {len(result.get('new_customer_accounts', []))}")
            logger.info(f"New Supplier Accounts   : {len(result.get('new_supplier_accounts', []))}")
            
            if result.get("errors"):
                logger.warning(f"⚠️  Total Errors Found   : {len(result['errors'])}")
                for err in result["errors"][:10]:  # limit output
                    logger.warning(f"   → {err}")
        else:
            logger.warning("⚠️ Warning: full_sync did not return a dictionary")

    except Exception as e:
        logger.exception(f"❌ Full Sync Failed: {e}")
        sys.exit(1)
    finally:
        if db:
            try:
                db.close()
                logger.info("✅ Database session closed")
            except:
                pass

    logger.info("=" * 90)
    logger.info(f"FULL SYNC FINISHED at {datetime.now()}")
    logger.info("=" * 90)


if __name__ == "__main__":
    main()