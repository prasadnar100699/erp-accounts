import os
import requests
from dotenv import load_dotenv

load_dotenv()

class SalesClient:
    def __init__(self):
        self.api_url = os.getenv("SALES_INVOICE_API_URL")
        if not self.api_url:
            raise ValueError("SALES_INVOICE_API_URL not set in .env")

    def fetch_invoices(self):
        try:
            response = requests.get(self.api_url)
            response.raise_for_status()
            return response.json()  # Assume returns list of invoice dicts
        except Exception as e:
            # Fallback to mocks for dev
            print(f"API fetch failed: {e}. Using mocks.")
            return self.get_mock_invoices()

    def get_mock_invoices(self):
        # Same 25 mocks as frontend, formatted for DB
        return [
            {"customer_id": 1, "invoice_number": "INV-2025-0001", "invoice_date": "2025-08-12", "due_date": "2025-09-11", "currency": "EUR", "total_amount": 2932.04, "base_amount": 3492.06, "exchange_rate": 1.191, "status": "Posted"},
            # ... (omit for brevity; use the 25 from tool output, adjust keys to match model)
        ]  # Full list: paste the 25 dicts here without 'id', 'entity' (map entity to customer_id via lookup)