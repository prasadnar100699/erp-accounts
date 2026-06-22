"""BCB bank slip implementation using ReportLab.

This is a concrete implementation of `BankSlipBase` for BCB (Banque de la
Republique du Burundi). It demonstrates a full, production-ready layout that
other banks should follow.
"""
from typing import Any, Dict, List
import os

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import inch
from reportlab.platypus import Paragraph, Spacer, Table, TableStyle, Image

from .base import BankSlipBase


class BCBSlip(BankSlipBase):
    """BCB-specific slip implementation matching official DEMANDE DE TRANSFERT format."""

    # Template identifiers (auto-populated by seeder)
    TEMPLATE_NO = 1
    TEMPLATE_UID = "template_0001"

    LOGO_PATH = "/var/www/html/alchem/alchem-accounts/backend/images/bank_logos/bcb_bank_logo.png"

    def build_header(self, data: Dict[str, Any]) -> List:
        """Build header with logo and bank name."""
        elements: List = []
        styles = getSampleStyleSheet()

        # Logo
        if os.path.exists(self.LOGO_PATH):
            logo = Image(
                self.LOGO_PATH,
                width=0.95 * inch,
                height=0.50 * inch,
            )
        else:
            logo = Paragraph(
                "BCB",
                ParagraphStyle(
                    "LogoFallback",
                    fontSize=18,
                    fontName="Helvetica-Bold",
                    textColor=colors.darkblue,
                ),
            )

        # Header table
        header = Table(
            [[logo]],
            colWidths=[1.3 * inch],
            rowHeights=[0.6 * inch],
        )

        header.setStyle(
            TableStyle(
                [
                    ("VALIGN", (0, 0), (0, 0), "TOP"),
                    ("VALIGN", (1, 0), (1, 0), "BOTTOM"),
                    ("LEFTPADDING", (0, 0), (-1, -1), 0),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                    ("TOPPADDING", (0, 0), (-1, -1), 0),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
                    ("GRID", (0, 0), (-1, -1), 0, colors.transparent),
                ]
            )
        )

        elements.append(header)
        elements.append(Spacer(1, 0.06 * inch))

        # Main title
        elements.append(
            Paragraph(
                "DEMANDE DE TRANSFERT",
                ParagraphStyle(
                    "MainTitle",
                    fontSize=13,
                    fontName="Helvetica-Bold",
                    alignment=TA_CENTER,
                    spaceAfter=3,
                ),
            )
        )

        # Intro
        elements.append(
            Paragraph(
                "Je prie la Banque de Crédit de Bujumbura d'effectuer le transfert suivant :",
                ParagraphStyle(
                    "Intro",
                    fontSize=9.5,
                    alignment=TA_LEFT,
                    spaceAfter=8,
                ),
            )
        )

        return elements

    def build_beneficiary(self, data: Dict[str, Any]) -> List:
        """Build beneficiary and amount sections."""
        beneficiary_data = [
            [
                Paragraph(
                    "BÉNÉFICIAIRE<br/>(Ecrire en MAJUSCULES)",
                    ParagraphStyle(
                        name="Header",
                        fontSize=11,
                        fontName="Helvetica-Bold",
                        alignment=TA_CENTER,
                    ),
                ),
                "",
            ],
            ["NOM & PRENOM", data.get("beneficiary_name", "N/A")],
            ["ADRESSE", data.get("beneficiary_address", "N/A")],
            ["BANQUE", data.get("beneficiary_bank", "N/A")],
            ["CODE SWIFT/BIC", data.get("swift_bic", "N/A")],
            ["COMPTE / IBAN", data.get("account_iban", "N/A")],
            ["MONTANT (En Lettres)", data.get("amount_letters", "N/A")],
            ["MONTANT (En Chiffres)", data.get("amount_figures", "N/A")],
        ]

        table = Table(beneficiary_data, colWidths=[200, 350])
        table.setStyle(
            TableStyle(
                [
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.black),
                    ("SPAN", (0, 0), (1, 0)),
                    ("ALIGN", (0, 0), (1, 0), "CENTER"),
                    ("VALIGN", (0, 0), (1, 0), "MIDDLE"),
                    ("FONTNAME", (0, 0), (1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (1, 0), 11),
                    ("ALIGN", (0, 1), (0, -1), "LEFT"),
                    ("FONTNAME", (0, 1), (0, -1), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 1), (0, -1), 10),
                    ("ALIGN", (1, 1), (1, -1), "LEFT"),
                    ("FONTSIZE", (1, 1), (1, -1), 10),
                    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                    ("LEFTPADDING", (0, 0), (-1, -1), 6),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                ]
            )
        )

        return [table, Spacer(1, 0.15 * inch)]

    def build_amount(self, data: Dict[str, Any]) -> List:
        """Amounts are included in beneficiary section."""
        return []

    def build_sender(self, data: Dict[str, Any]) -> List:
        """Build sender/donor section."""
        sender_data = [
            [
                Paragraph(
                    "DONNEUR D'ORDRE<br/>(Ecrire en MAJUSCULES)",
                    ParagraphStyle(
                        name="Header",
                        fontSize=11,
                        fontName="Helvetica-Bold",
                        alignment=TA_CENTER,
                    ),
                ),
                "",
            ],
            ["NOM & PRENOM", data.get("sender_name", "N/A")],
            ["ADRESSE", data.get("sender_address", "N/A")],
            [
                "TELEPHONE ET E-MAIL",
                f"Tél : {data.get('sender_phone', 'N/A')}   Email : {data.get('sender_email', 'N/A')}",
            ],
            ["COMPTE A DEBITER", data.get("sender_account", "N/A")],
            ["MOTIF", data.get("motif", "N/A")],
            ["DATE", data.get("date", "N/A")],
            ["SIGNATURE", ""],
        ]

        table = Table(sender_data, colWidths=[200, 350])
        table.setStyle(
            TableStyle(
                [
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.black),
                    ("SPAN", (0, 0), (1, 0)),
                    ("ALIGN", (0, 0), (1, 0), "CENTER"),
                    ("FONTNAME", (0, 0), (1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (1, 0), 11),
                    ("ALIGN", (0, 1), (0, -1), "LEFT"),
                    ("FONTNAME", (0, 1), (0, -1), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 1), (0, -1), 10),
                    ("ALIGN", (1, 1), (1, -1), "LEFT"),
                    ("FONTSIZE", (1, 1), (1, -1), 10),
                    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                    ("LEFTPADDING", (0, 0), (-1, -1), 6),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                ]
            )
        )

        return [table, Spacer(1, 0.15 * inch)]

    def build_footer(self, data: Dict[str, Any]) -> List:
        """Build bank reserved section and footer."""
        elements: List = []

        # Combined footer table
        footer_data = [
            ["AUX INDICATIONS DE LA BANQUE", ""],
            ["GRILLE D'ENTREE", "POSITIONNEMENT"],
            ["License No. :", data.get("license_no", " ")],
            ["BIF A/c No :", data.get("bif_account", " ")],
        ]
        footer_table = Table(footer_data, colWidths=[200, 350])
        footer_table.setStyle(
            TableStyle(
                [
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.black),
                    ("SPAN", (0, 0), (1, 0)),
                    ("ALIGN", (0, 0), (1, 0), "CENTER"),
                    ("FONTNAME", (0, 0), (1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (1, 0), 9),
                    ("ALIGN", (0, 1), (1, 1), "CENTER"),
                    ("FONTNAME", (0, 1), (1, 1), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 1), (1, 1), 8),
                    ("ALIGN", (0, 2), (0, -1), "LEFT"),
                    ("ALIGN", (1, 2), (1, -1), "LEFT"),
                    ("FONTSIZE", (0, 2), (-1, -1), 8),
                    ("LEFTPADDING", (0, 0), (-1, -1), 3),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 3),
                    ("TOPPADDING", (0, 0), (-1, -1), 2),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
                ]
            )
        )
        elements.append(footer_table)

        # Legal footer
        small_style = ParagraphStyle("Small", fontSize=7, leading=9, alignment=TA_LEFT)
        footer_text = (
            "Siège social : Bd. Patrice Emery LUMUMBA B.P. 300 - Bujumbura - BURUNDI "
            "Tél : (257) 22 20 11 11 Fax : (257) 22 21 15 Capital : 15.500.000 BIF   "
            "Site web : www.bcb.bi   e-mail : info@bcb.bi   SWIFT : BCRBBIBI   R.C. : 15560   NIF : 4000004509"
        )
        elements.append(Spacer(1, 0.12 * inch))
        elements.append(Paragraph(footer_text, small_style))

        return elements


__all__ = ["BCBSlip"]
