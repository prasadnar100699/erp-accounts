from enum import Enum

class Currency(Enum):
    USD = "USD"
    EUR = "EUR"
    # Add more as needed

class AccountType(Enum):
    ASSET = "ASSET"
    LIABILITY = "LIABILITY"
    EQUITY = "EQUITY"
    REVENUE = "REVENUE"
    EXPENSE = "EXPENSE"