"""BBCI bank slip - closer visual match to target scanned blank form."""
from typing import Any, Dict, List
import os
import logging

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import inch
from reportlab.platypus import Paragraph, Spacer, Table, TableStyle, Image

from .base import BankSlipBase

logger = logging.getLogger(__name__)


class BBCISlip(BankSlipBase):
    TEMPLATE_NO = 6
    TEMPLATE_UID = "template_0006"

    # Construct logo path relative to this file's location
    _base_dir = os.path.dirname(__file__)
    LOGO_PATH = os.path.normpath(os.path.join(_base_dir, '../../..', 'images', 'bank_logos', 'bbci_bank_logo.png'))

    def build_header(self, data: Dict[str, Any]) -> List:
        from reportlab.lib.pagesizes import A4
        PAGE_WIDTH = A4[0] - 1.4 * inch          # tighter side margins
        usable_width = PAGE_WIDTH

        logo_size = 0.55 * inch
        if os.path.exists(self.LOGO_PATH):
            logo = Image(self.LOGO_PATH, width=logo_size, height=logo_size * 0.7)
        else:
            # Better simulation of small boxed X logo
            logo = Table(
                [["X"]], colWidths=[logo_size], rowHeights=[logo_size * 0.7],
                style=TableStyle([("BOX", (0,0), (-1,-1), 0.8, colors.black),
                                  ("FONTSIZE", (0,0), (-1,-1), 18),
                                  ("ALIGN", (0,0), (-1,-1), "CENTER"),
                                  ("VALIGN", (0,0), (-1,-1), "MIDDLE")])
            )

        bank_name = Paragraph(
            "<b>BANQUE BURUNDAISE POUR LE COMMERCE ET L'INVESTISSEMENT S.M.</b>",
            ParagraphStyle(name="Bank", fontName="Helvetica-Bold", fontSize=10.2, alignment=TA_CENTER, leading=11)
        )
        bank_details = Paragraph(
            "Capital BIF 17.645.000.000 B.P. 2320 BUJUMBURA-BURUNDI TLX 5012 BDI",
            ParagraphStyle(name="Details", fontName="Helvetica", fontSize=7.0, alignment=TA_CENTER, leading=8.2)
        )
        title = Paragraph(
            "<b>ORDRE DE PAIEMENT EN MONNAIES ETRANGERES</b>",
            ParagraphStyle(name="Title", fontName="Helvetica-Bold", fontSize=11.5, alignment=TA_CENTER, leading=12.5)
        )
        num = Paragraph(
            f"N° {data.get('slip_number', '3537')}",
            ParagraphStyle(name="Num", fontName="Helvetica-Bold", fontSize=11, alignment=TA_RIGHT)
        )

        header_row = Table(
            [[logo, bank_name, num]],
            colWidths=[0.7*inch, usable_width - 1.6*inch, 0.9*inch],
            rowHeights=[0.45*inch]
        )
        header_row.setStyle(TableStyle([
            ("VALIGN", (0,0), (-1,-1), "MIDDLE"),
            ("ALIGN", (1,0), (1,0), "CENTER"),
            ("ALIGN", (2,0), (2,0), "RIGHT"),
            ("LEFTPADDING", (0,0), (-1,-1), 4),
            ("RIGHTPADDING", (0,0), (-1,-1), 4),
        ]))

        return [
            header_row,
            bank_details,
            Spacer(1, 0.04*inch),
            title,
            Spacer(1, 0.03*inch)
        ]

    def build_beneficiary(self, data: Dict[str, Any]) -> List:
        from reportlab.lib.pagesizes import A4
        usable_width = A4[0] - 1.4 * inch

        lbl = ParagraphStyle("Lbl", fontName="Helvetica-Bold", fontSize=9.0, alignment=TA_LEFT, leading=10.2)
        val = ParagraphStyle("Val", fontName="Helvetica", fontSize=9.0, alignment=TA_LEFT, leading=10.2)
        res_lbl = ParagraphStyle("ResLbl", fontName="Helvetica-Bold", fontSize=8.4, alignment=TA_LEFT, leading=9.6)
        res_val = ParagraphStyle("ResVal", fontName="Helvetica", fontSize=8.4, alignment=TA_LEFT, leading=9.6)
        foot = ParagraphStyle("Foot", fontName="Helvetica", fontSize=7.0, alignment=TA_CENTER, leading=8.5)

        def dots(n=48): return Paragraph('.' * n, val)

        # ─── Main form ────────────────────────────────────────────────
        cw = [usable_width * 0.265, usable_width * 0.215, usable_width * 0.52]

        rows = [
            [Paragraph("Donneur d'ordre", lbl), Paragraph("Monnaie", lbl), Paragraph("Montant", lbl)],
            [Paragraph("Adresse", lbl), Paragraph("La somme de", lbl), ''],
            [dots(45), dots(55), dots(75)],
            [dots(45), '', ''],
            [Paragraph("Bénéficiaire", lbl), '', ''],
            [dots(28), Paragraph("( ) D.I.", val), ''],
            ['', Paragraph("( ) Modèle A n°", val), ''],
            ['', Paragraph("( ) Autres", val), ''],
            [Paragraph("Adresse", lbl), '', ''],
            [dots(45), '', ''],
            [Paragraph("Banque du bénéficiaire", lbl), Paragraph("Modalité de paiement", lbl), ''],
            [dots(28), Paragraph("( ) Transfert par SWIFT", val), ''],
            [Paragraph("Compte N°", lbl), '', ''],
            [dots(28), '', ''],
            [Paragraph("Adresse", lbl), '', ''],
            [dots(45), '', ''],
            [Paragraph("Communication", lbl), Paragraph("Contre paiement", lbl), ''],
            [dots(45), Paragraph("( ) en espèce", val), ''],
            ['', Paragraph("( ) Chèque n°", val), ''],
            ['', Paragraph("( ) débit du compte n°", val), ''],
            [dots(45), '', ''],
            [dots(45), Paragraph("Signature", lbl), dots(38)],
        ]

        main_tbl = Table(rows, colWidths=cw, rowHeights=[0.158*inch] * len(rows))

        main_tbl.setStyle(TableStyle([
            ("BOX", (0,0), (-1,-1), 1.0, colors.black),
            ("INNERGRID", (0,0), (-1,-1), 0.35, colors.black),
            ("SPAN", (1,1), (2,1)),                    # La somme de spans right
            ("ALIGN", (1,1), (2,1), "LEFT"),
            ("SPAN", (0,4), (2,4)), ("SPAN", (0,8), (2,8)), ("SPAN", (0,9), (2,9)),
            ("SPAN", (0,14),(2,14)), ("SPAN", (0,15),(2,15)),
            ("SPAN", (0,20),(2,20)), ("SPAN", (0,21),(2,21)),
            ("LINEBEFORE", (1,0), (1,-1), 1.2, colors.black),   # stronger left-right separator
            ("VALIGN", (0,0), (-1,-1), "MIDDLE"),
            ("LEFTPADDING", (0,0), (-1,-1), 4),
            ("RIGHTPADDING", (0,0), (-1,-1), 4),
            ("TOPPADDING", (0,0), (-1,-1), 0.5),
            ("BOTTOMPADDING", (0,0), (-1,-1), 0.5),
        ]))

        # ─── Reserve ──────────────────────────────────────────────────
        cw_res = [usable_width*0.30, usable_width*0.22, usable_width*0.24, usable_width*0.24]

        res_rows = [
            [Paragraph("Taux de change", res_lbl), dots(20),
             Paragraph("Montant /", res_lbl), dots(20)],
            [Paragraph("Cions sur transfert", res_val), dots(20),
             Paragraph("Etabli par :", res_lbl), dots(20)],
            [Paragraph("Cions de charge", res_val), dots(20),
             Paragraph("Vérifié par :", res_lbl), dots(20)],
            [Paragraph("Frais d'émargement", res_val), dots(20),
             Paragraph("Préposés aux comptes :", res_lbl), dots(20)],
            [Paragraph("Frais de port", res_val), dots(20),
             Paragraph("Signature", res_lbl), dots(20)],
            [Paragraph("Frais d'envoi / Courrier", res_val), dots(20), '', ''],
            [Paragraph("Frais du correspondant", res_val), dots(20), '', ''],
            [Paragraph("TOTAL", res_lbl), dots(20), '', ''],
        ]

        res_tbl = Table(res_rows, colWidths=cw_res, rowHeights=[0.155*inch]*len(res_rows))
        res_tbl.setStyle(TableStyle([
            ("BOX", (0,0), (-1,-1), 1.0, colors.black),
            ("INNERGRID", (0,0), (-1,-1), 0.35, colors.black),
            ("SPAN", (0,5), (1,5)), ("SPAN", (0,6), (1,6)), ("SPAN", (0,7), (1,7)),
            ("ALIGN", (0,0), (0,-1), "LEFT"),
            ("ALIGN", (2,0), (2,4), "LEFT"),
            ("VALIGN", (0,0), (-1,-1), "MIDDLE"),
            ("LEFTPADDING", (0,0), (-1,-1), 4),
            ("RIGHTPADDING", (0,0), (-1,-1), 4),
            ("TOPPADDING", (0,0), (-1,-1), 0.5),
            ("BOTTOMPADDING", (0,0), (-1,-1), 0.5),
        ]))

        res_title = Table(
            [[Paragraph("RESERVE A LA BANQUE", ParagraphStyle("ResTitle", fontName="Helvetica-Bold", fontSize=9.6, alignment=TA_CENTER))]],
            colWidths=[usable_width], rowHeights=[0.19*inch]
        )
        res_title.setStyle(TableStyle([("BOX", (0,0), (-1,-1), 1.0, colors.black)]))

        footer = Paragraph(
            "R.C. 28480 • Bujumbura-Burundi • Tél. 22 22 33 28 - 22 24 32 84 • Fax 22 22 33 39",
            foot
        )

        return [
            main_tbl,
            Spacer(1, 0.02*inch),
            res_title,
            res_tbl,
            Spacer(1, 0.04*inch),
            footer
        ]

    def build_amount(self, data: Dict[str, Any]) -> List: return []
    def build_sender(self, data: Dict[str, Any]) -> List: return []
    def build_footer(self, data: Dict[str, Any]) -> List: return []