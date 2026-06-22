# backend/app/services/bank_slips/base.py
"""Abstract base for bank slip PDF generation.

Defines a clean interface for bank-specific slip implementations.
"""
from abc import ABC, abstractmethod
from io import BytesIO
from typing import Any, Dict, List
from datetime import datetime
from decimal import Decimal
from app.utils.amount_words import amount_to_words

from reportlab.lib.pagesizes import A4
from reportlab.platypus import SimpleDocTemplate


class BankSlipBase(ABC):
    """Abstract base class for bank slip generators.

    Subclasses must implement the layout building methods. `generate_pdf`
    composes the document by calling those helpers in a consistent order.
    """

    def __init__(self, page_size=A4):
        self.page_size = page_size

        # Custom margins (match BCB form)
        self.left_margin = 36     # 0.5 inch
        self.right_margin = 36
        self.top_margin = 18      # VERY SMALL top margin
        self.bottom_margin = 25

    @abstractmethod
    def build_header(self, data: Dict[str, Any]) -> List:
        """Return a list of Flowables for the header section."""

    @abstractmethod
    def build_beneficiary(self, data: Dict[str, Any]) -> List:
        """Return a list of Flowables for the beneficiary section."""

    @abstractmethod
    def build_amount(self, data: Dict[str, Any]) -> List:
        """Return a list of Flowables for the amount section."""

    @abstractmethod
    def build_sender(self, data: Dict[str, Any]) -> List:
        """Return a list of Flowables for the sender/donor section."""

    @abstractmethod
    def build_footer(self, data: Dict[str, Any]) -> List:
        """Return a list of Flowables for the footer / bank reserves."""

    def get_default_data(self) -> Dict[str, Any]:
        """Return sensible default sample data. Subclasses may extend."""
        # Attempt to generate an example `amount_letters` via the canonical
        # utility. Fall back to a static string if lookup/utility is unavailable.
        amount_figures = "8,500,000.00 BIF"
        try:
            amount_value = Decimal('8500000.00')
            currency_code = amount_figures.split()[-1]
            amount_letters = amount_to_words(amount_value, currency_code)
        except Exception:
            amount_letters = "EIGHT MILLION FIVE HUNDRED THOUSAND BURUNDIAN FRANCS ONLY"

        return {
            "beneficiary_name": "ABC International Trading Ltd",
            "beneficiary_address": "123 Kibuye, Bujumbura",
            "bank_name": "Banque de la Republique du Burundi",
            "swift_code": "BCBIBIDA",
            "account_number": "1234567890123456",
            "iban_code": "BI76BCBR123456789012",
            "amount_letters": amount_letters,
            "amount_figures": amount_figures,
            "sender_name": "Alchem Industries SURL",
            "sender_address": "13, rue de la victoire, P.O. Box 2491 Bujumbura, Burundi",
            "sender_phone": "Tel: +257 79 08 08 08",
            "sender_email": "finance@alchemind.com",
            "sender_account": "01100162846-95 [USD]",
            "motif": "Payment In Advance",
            "date": datetime.now().strftime("%d/%m/%Y"),
            "bif_account": "[Company BIF account Number]",
            "license_no": "[License number]",
        }

    def get_empty_data(self) -> Dict[str, Any]:
        """Return empty template data with all fields as N/A."""
        return {
            "beneficiary_name": "N/A",
            "beneficiary_address": "N/A",
            "bank_name": "N/A",
            "swift_code": "N/A",
            "account_number": "N/A",
            "iban_code": "N/A",
            "amount_letters": "N/A",
            "amount_figures": "N/A",
            "sender_name": "N/A",
            "sender_address": "N/A",
            "sender_phone": "N/A",
            "sender_email": "N/A",
            "sender_account": "N/A",
            "motif": "N/A",
            "date": "N/A",
            "bif_account": "N/A",
            "license_no": "N/A",
        }

    def generate_pdf(self, data: Dict[str, Any] = None) -> bytes:
        """Compose the PDF document and return bytes.

        The generation order is: header -> beneficiary -> bank/amount -> sender -> footer
        """
        if data is None:
            data = self.get_default_data()

        buffer = BytesIO()
        doc = SimpleDocTemplate(
            buffer,
            pagesize=self.page_size,
            leftMargin=self.left_margin,
            rightMargin=self.right_margin,
            topMargin=self.top_margin,
            bottomMargin=self.bottom_margin,
        )


        elements: List = []
        elements.extend(self.build_header(data))
        elements.extend(self.build_beneficiary(data))
        elements.extend(self.build_amount(data))
        elements.extend(self.build_sender(data))
        elements.extend(self.build_footer(data))

        doc.build(elements)
        pdf_bytes = buffer.getvalue()
        buffer.close()
        return pdf_bytes
