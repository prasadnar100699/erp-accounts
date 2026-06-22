from pydantic import BaseModel
from typing import Optional

class PaymentTermsResponse(BaseModel):
    payment_terms_id: int
    name: str
    days: Optional[int] = None
    description: Optional[str] = None
    payment_percentage: Optional[str] = None

    class Config:
        orm_mode = True
