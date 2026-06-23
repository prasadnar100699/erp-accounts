from sqlalchemy.orm import declarative_base

Base = declarative_base()

# IMPORT ALL MODELS HERE - but NOT the subpackage models to avoid circular imports
# Instead rely on init_db.py to import all subpackages
