from sqlalchemy.orm import Session

def commit_or_rollback(db: Session, func):
    try:
        result = func()
        db.commit()
        return result
    except Exception as e:
        db.rollback()
        raise e