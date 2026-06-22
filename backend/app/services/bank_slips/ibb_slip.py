"""IBB bank slip implementation using ReportLab.

This is a concrete implementation of `BankSlipBase` for IBB (Interbank Burundi).
It aims to match the official "ORDRE DE PAIEMENT A L'INTERBANK BURUNDI" layout as closely as possible.
"""
from typing import Any, Dict, List
import os
import logging

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, Spacer, Table, TableStyle, Image

from .base import BankSlipBase   # assuming this exists

logger = logging.getLogger(__name__)


class IBBSlip(BankSlipBase):
    TEMPLATE_NO = 2
    TEMPLATE_UID = "template_0002"

    _base_dir = os.path.dirname(__file__)
    LOGO_PATH = os.path.normpath(os.path.join(_base_dir, '../../..', 'images', 'bank_logos', 'ibb_bank_logo.png'))

    def build_header(self, data: Dict[str, Any]) -> List:
        elements: List = []

        if os.path.exists(self.LOGO_PATH):
            logo = Image(self.LOGO_PATH, width=28*mm, height=15*mm)
        else:
            logo = Paragraph("IBB", ParagraphStyle("LogoFallback", fontSize=22, fontName="Helvetica-Bold", textColor=colors.darkblue))

        bank_name = Paragraph(
            "INTERBANK BURUNDI s.a.",
            ParagraphStyle("BankName", fontSize=12, fontName="Helvetica-Bold", alignment=TA_CENTER)
        )

        header_table = Table(
            [[logo, bank_name]],
            colWidths=[35*mm, 150*mm],
            rowHeights=[18*mm],
        )
        header_table.setStyle(TableStyle([
            ("VALIGN", (0,0), (0,0), "MIDDLE"),
            ("VALIGN", (1,0), (1,0), "MIDDLE"),
            ("ALIGN", (1,0), (1,0), "CENTER"),
            ("LEFTPADDING", (0,0), (-1,-1), 0),
            ("RIGHTPADDING", (0,0), (-1,-1), 0),
            ("TOPPADDING", (0,0), (-1,-1), 0),
            ("BOTTOMPADDING", (0,0), (-1,-1), 0),
        ]))

        elements.append(header_table)
        elements.append(Spacer(1, 3*mm))

        elements.append(Paragraph(
            "ORDRE DE PAIEMENT A L'INTERBANK BURUNDI",
            ParagraphStyle("MainTitle", fontSize=13, fontName="Helvetica-Bold", alignment=TA_CENTER, spaceAfter=1*mm)
        ))

        elements.append(Paragraph(
            "PAYMENT ORDER TO INTERBANK BURUNDI",
            ParagraphStyle("Subtitle", fontSize=9, fontName="Helvetica-Oblique", alignment=TA_CENTER, spaceAfter=6*mm)
        ))

        return elements

    def build_beneficiary(self, data: Dict[str, Any]) -> List:
        label_style = ParagraphStyle('Label',   fontName='Helvetica-Bold', fontSize=8.5, alignment=TA_LEFT, leading=10.5)
        value_style = ParagraphStyle('Value',   fontName='Helvetica',      fontSize=9.2, alignment=TA_LEFT, leading=11)
        header_style = ParagraphStyle('Header', fontName='Helvetica-Bold', fontSize=9.0, alignment=TA_LEFT, leading=10.5)

        rows = [
            # 0 - header row
            [
                Paragraph("Monnaie<br/>Currency", header_style),
                Paragraph("Montant en chiffres<br/>Amount in figures", header_style),
                Paragraph("[Approved amount auto reflect payment waiting list]", value_style),
            ],
            # 1 - Bénéficiaire & Adresse + address in same row
            [
                Paragraph("Bénéficiaire & Adresse<br/>Beneficiary & Address", label_style),
                Paragraph(
                    f"{data.get('beneficiary_name', 'N/A')}<br/>{data.get('beneficiary_address', 'N/A')}",
                    value_style
                ),
                "",
            ],
            # 2 - Banque & N° de Compte
            [
                Paragraph("Banque & N° de Compte<br/>Bank & A/C number", label_style),
                Paragraph(
                    f"Account: {data.get('account_number', 'N/A')}<br/>"
                    f"Bank: {data.get('bank_name', 'N/A')}<br/>"
                    f"Swift Code: {data.get('swift_code', 'N/A')}",
                    value_style
                ),
                "",
            ],
            # 3 - Montant en lettres (full width, value only)
            [
                Paragraph("Montant en lettres<br/>Amount in block letters", label_style),
                Paragraph(data.get("amount_in_words", "N/A"), value_style),
                "",
            ],
            # 4 - Détails du Paiement
            [
                Paragraph("Détails du Paiement<br/>Payment details", label_style),
                Paragraph(data.get("payment_details", "[ProformaNumber From Payment waiting list...]"), value_style),
                "",
            ],
            # 5 - Date & Signature (split: date | signature space)
            [
                Paragraph("Date & Signature<br/>Date & Signature", label_style),
                Paragraph(data.get("date", "  /  /    "), value_style),
                Paragraph(" ", value_style),   # empty → for signature
            ],
            # 6 - Donneur d'ordre + address in same row
            [
                Paragraph("Donneur d'ordre<br/>Principal", label_style),
                Paragraph(
                    f"{data.get('sender_name', 'ALCHEM INDUSTRIES, P.O. Box 2491 Bujumbura, Burundi')}<br/>"
                    f"{data.get('sender_address', '13, rue de la victoire, P.O. Box 2491 Bujumbura, Burundi')}",
                    value_style
                ),
                "",
            ],
            # 7 - Numéro de Compte (last row)
            [
                Paragraph("Numéro de Compte<br/>Account number", label_style),
                Paragraph(data.get("company_account", "[Company account number]"), value_style),
                "",
            ],
        ]

        table = Table(
            rows,
            colWidths=[42*mm, 74*mm, 74*mm],
            hAlign="CENTER",
        )

        style_list = [
            ("BOX", (0,0), (-1,-1), 1.1, colors.black),
            ("GRID", (0,0), (-1,-1), 0.45, colors.black),
            ("BACKGROUND", (0,0), (-1,0), colors.lightgrey),
            ("VALIGN", (0,0), (-1,0), "MIDDLE"),
            ("VALIGN", (0,1), (-1,-1), "TOP"),
            ("LEFTPADDING", (0,0), (-1,-1), 5),
            ("RIGHTPADDING", (0,0), (-1,-1), 5),
            ("TOPPADDING", (0,0), (-1,-1), 4),
            ("BOTTOMPADDING", (0,0), (-1,-1), 4),

            # Span right two columns for all rows except date/signature
            ("SPAN", (1,1), (2,1)),
            ("SPAN", (1,2), (2,2)),
            ("SPAN", (1,3), (2,3)),
            ("SPAN", (1,4), (2,4)),
            ("SPAN", (1,6), (2,6)),
            ("SPAN", (1,7), (2,7)),

            # Row 5 (Date & Signature) → NO span → vertical divider appears
        ]

        table.setStyle(TableStyle(style_list))
        return [table, Spacer(1, 6*mm)]

    def build_amount(self, data: Dict[str, Any]) -> List:
        return []

    def build_sender(self, data: Dict[str, Any]) -> List:
        return []

    def build_footer(self, data: Dict[str, Any]) -> List:
        elements = []

        tiny = ParagraphStyle("Tiny", fontSize=6.4, leading=7.6, alignment=TA_LEFT)
        small = ParagraphStyle("Small", fontSize=7.5, leading=9, alignment=TA_LEFT)
        bullet = ParagraphStyle("Bullet", fontSize=9, fontName="Helvetica", alignment=TA_LEFT, leftIndent=0, spaceAfter=1.5)

        elements.append(Paragraph(
            "Frais et commissions [Company Account Number] Cet ordre de Paiement ne peut être remis d'une tierce personne. La Banque se réserve le droit de ne pas executer les ordres de paiement portant des ratures, surcharges ou des traces de gommage. Les frais lies sur ce transfert seront a charge du donneur d'ordre.",
            tiny
        ))
        elements.append(Spacer(1, 2*mm))

        elements.append(Paragraph(
            "_Cet ordre de Paiement ne peut etre remis d'une tierce personne. La Banque se reserve le droit de ne pas executer les ordres de paiement portant des ratures, surcharges ou des traces de gommage. Les frais lies sur ce transfert sont a charge :",
            small
        ))
        elements.append(Spacer(1, 2*mm))

        fr_texts = [
            Paragraph("- Du donneur d'ordre", bullet),
            Paragraph("- Du bénéficiaire", bullet),
        ]
        fr_boxes = Table(
            [[""], [""]],
            colWidths=[9*mm],
            rowHeights=[5*mm]*2
        )
        fr_boxes.setStyle(TableStyle([
            ("BOX", (0,0), (0,1), 1, colors.black),
            ("GRID", (0,0), (0,1), 0.6, colors.black),
            ("ALIGN", (0,0), (0,1), "CENTER"),
            ("VALIGN", (0,0), (0,1), "MIDDLE"),
        ]))

        fr_combined = Table(
            [[fr_texts, fr_boxes]],
            colWidths=[135*mm, 12*mm],
            style=[("VALIGN", (0,0), (1,0), "MIDDLE"), ("ALIGN", (1,0), (1,0), "CENTER")]
        )
        elements.append(fr_combined)
        elements.append(Spacer(1, 4*mm))

        elements.append(Paragraph(
            "_ This order Payment should not be submitted to a third party person. The Bank remains in the full right to not carry out orders to payment with deletions, additions or gumming traces. All charges on this transfer is incumbent on :",
            small
        ))
        elements.append(Spacer(1, 2*mm))

        en_texts = [
            Paragraph("- The beneficiary", bullet),
            Paragraph("- The principal", bullet),
        ]
        en_boxes = Table(
            [[""], [""]],
            colWidths=[9*mm],
            rowHeights=[5*mm]*2
        )
        en_boxes.setStyle(TableStyle([
            ("BOX", (0,0), (0,1), 1, colors.black),
            ("GRID", (0,0), (0,1), 0.6, colors.black),
            ("ALIGN", (0,0), (0,1), "CENTER"),
            ("VALIGN", (0,0), (0,1), "MIDDLE"),
        ]))

        en_combined = Table(
            [[en_texts, en_boxes]],
            colWidths=[135*mm, 12*mm],
            style=[("VALIGN", (0,0), (1,0), "MIDDLE"), ("ALIGN", (1,0), (1,0), "CENTER")]
        )
        elements.append(en_combined)

        return elements

__all__ = ["IBBSlip"]