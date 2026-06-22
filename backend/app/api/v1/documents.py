# backend/app/api/v1/documents.py
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from sqlalchemy import text
import os
import urllib.parse
import logging


from app.db.session import get_db
from app.core.config import settings

logger = logging.getLogger(__name__)

router = APIRouter()

@router.get("/documents")
def get_documents(transaction_key: str = Query(...), db: Session = Depends(get_db)):

    user_db_name = os.getenv("USER_DB_NAME", getattr(settings, "USER_DB_NAME", "alchem_user"))
    # Fallback to 'alchem_user' if not set
    docs = db.execute(
        text(f"""
        SELECT d.document_key, d.document_name, d.file_path, d.doc_category_key, d.doc_type_key,
               dc.category_desc, dt.doc_desc
        FROM {user_db_name}.documents d
        LEFT JOIN {user_db_name}.document_category dc ON d.doc_category_key = dc.category_key
        LEFT JOIN {user_db_name}.document_type dt ON d.doc_type_key = dt.doc_type_key
        WHERE d.transaction_key = :transaction_key
        """),
        {"transaction_key": transaction_key}
    ).fetchall()

    if not docs:
        return []

    tomcat_base = os.getenv("TOMCAT_DOCUMENT_BASE_URL", "http://alchem.tejgroup.in:8085/uploads/alchem").rstrip('/')

    result = []
    for row in docs:
        download_url = None
        filename = (row.document_name or "document").strip()

        if row.file_path:
            logger.info(f"Raw file_path for {row.document_key}: {row.file_path}")

            # Try to extract the part after known base patterns
            path_lower = row.file_path.lower().replace('\\', '/')
            
            # Common base prefixes people store
            prefixes = [
                '/uploads/alchem/',
                'uploads/alchem/',
                '/alchem/',
                'alchem/',
            ]
            
            after_base = None
            for prefix in prefixes:
                if prefix in path_lower:
                    idx = path_lower.find(prefix) + len(prefix)
                    after_base = row.file_path[idx:].replace('\\', '/').lstrip('/')
                    break

            if after_base:
                # Clean double slashes, etc.
                after_base = '/'.join(p for p in after_base.split('/') if p)
                
                # If after_base already has filename → use it
                # Else → append filename
                if '.' in after_base.split('/')[-1]:  # looks like it has extension
                    rel_path = after_base
                else:
                    rel_path = f"{after_base.rstrip('/')}/{filename}" if after_base else filename
                
                download_url = f"{tomcat_base}/{rel_path}"
                
                # Optional: URL-encode only unsafe chars (but usually not needed for Tomcat)
                # download_url = urllib.parse.quote(download_url, safe=':/')
            
            else:
                # Fallback: assume file_path is already the relative part or full path
                cleaned = row.file_path.replace('\\', '/').strip('/')
                if cleaned.startswith('uploads/alchem/'):
                    rel_path = cleaned[len('uploads/alchem/'):]
                elif cleaned.startswith('/uploads/alchem/'):
                    rel_path = cleaned[len('/uploads/alchem/'):]
                else:
                    rel_path = cleaned
                
                if '.' not in rel_path.split('/')[-1]:
                    rel_path = f"{rel_path.rstrip('/')}/{filename}" if rel_path else filename
                
                download_url = f"{tomcat_base}/{rel_path}"

            logger.info(f"Generated download_url: {download_url}")

        result.append({
            "document_key": row.document_key,
            "document_name": filename,
            "file_path": row.file_path,
            "category_desc": row.category_desc or row.doc_category_key or "-",
            "doc_desc": row.doc_desc or row.doc_type_key or "-",
            "download_url": download_url,
        })

    return result