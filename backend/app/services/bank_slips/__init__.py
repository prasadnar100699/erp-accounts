"""Bank slip templates package

Expose slip classes and factory for generating bank-specific PDFs.
"""
from .factory import BankSlipFactory
from .base import BankSlipBase

__all__ = ["BankSlipFactory", "BankSlipBase"]
