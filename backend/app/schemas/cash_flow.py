# backend/app/schemas/cash_flow.py
from typing import List, Optional
from pydantic import BaseModel


class CashFlowNode(BaseModel):
    id: int
    code: str
    name: str
    inflow: float
    outflow: float
    net: float
    level: int
    isGroup: bool
    activity: str
    children: List["CashFlowNode"] = []


class CashFlowResponse(BaseModel):
    success: bool

    opening_cash_balance: float

    operating_activities: List[CashFlowNode]
    investing_activities: List[CashFlowNode]
    financing_activities: List[CashFlowNode]

    total_inflow: float
    total_outflow: float
    net_cash_flow: float

    closing_cash_balance: float

    is_balanced: bool


CashFlowNode.model_rebuild()