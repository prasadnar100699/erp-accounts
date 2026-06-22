import requests

from app.core.config import settings

class SupplierServiceClient:
    def get_suppliers(self):
        url = f"{settings.SUPPLIER_SERVICE_URL}/suppliers"
        response = requests.get(url)
        response.raise_for_status()
        return response.json()