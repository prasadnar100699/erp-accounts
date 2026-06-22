"""CRDB bank slip - exact match to original FORMULAIRE DE DEMANDE DE TRANSFERT.

Every element is drawn with reportlab canvas for precise pixel-accurate positioning.
"""
from io import BytesIO
from typing import Any, Dict
import os
import logging

from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics

logger = logging.getLogger(__name__)

try:
    from .base import BankSlipBase
except ImportError:
    class BankSlipBase:
        pass


class CRDBSlip(BankSlipBase):
    """CRDB slip matching the official transfer form exactly."""

    TEMPLATE_NO  = 3
    TEMPLATE_UID = "template_0003"

    _base_dir = os.path.dirname(__file__)
    LOGO_PATH = os.path.normpath(
        os.path.join(_base_dir, '../../..', 'images', 'bank_logos', 'crdb_bank_logo.png')
    )

    PAGE_W = 210 * mm
    PAGE_H = 297 * mm
    LM     = 13 * mm
    RM     = 13 * mm

    def get_empty_data(self):
        return {
            "sender_name": "", "sender_address": "", "sender_phone": "",
            "sender_email": "", "sender_account": "",
            "beneficiary_name": "", "beneficiary_address": "",
            "swift_bic": "", "account_iban": "", "beneficiary_bank": "",
            "currency": "", "amount_figures": "", "amount_letters": "",
            "motif": "",
        }

    def generate_pdf(self, data: Dict[str, Any] = None) -> bytes:
        if data is None:
            data = {}

        buf = BytesIO()
        c   = canvas.Canvas(buf, pagesize=A4)
        c.setStrokeColorRGB(0, 0, 0)
        c.setFillColorRGB(0, 0, 0)

        PW  = self.PAGE_W
        PH  = self.PAGE_H
        L   = self.LM
        R   = PW - self.RM
        IW  = R - L          # inner width ≈ 184 mm

        # ── helpers ─────────────────────────────────────────────────────────
        def hl(x1, x2, y_, lw=0.5):
            c.setLineWidth(lw); c.line(x1, y_, x2, y_)

        def vl(x_, y1, y2, lw=0.5):
            c.setLineWidth(lw); c.line(x_, y1, x_, y2)

        def bx(x_, y_bot, w_, h_, lw=0.5):
            c.setLineWidth(lw); c.rect(x_, y_bot, w_, h_, stroke=1, fill=0)

        def plain(s, x, y_, sz=7):
            c.setFont("Helvetica", sz); c.drawString(x, y_, s)

        def bold(s, x, y_, sz=7, align="left"):
            c.setFont("Helvetica-Bold", sz)
            if align == "center":  c.drawCentredString(x, y_, s)
            elif align == "right": c.drawRightString(x, y_, s)
            else:                  c.drawString(x, y_, s)

        def italic(s, x, y_, sz=7, align="left"):
            c.setFont("Helvetica-Oblique", sz)
            if align == "center":  c.drawCentredString(x, y_, s)
            else:                  c.drawString(x, y_, s)

        def bolditalic(s, x, y_, sz=7, align="left"):
            c.setFont("Helvetica-BoldOblique", sz)
            if align == "center":  c.drawCentredString(x, y_, s)
            else:                  c.drawString(x, y_, s)

        def dots(n=35):
            return "." * n

        def underline(x1, x2, y_):
            c.setLineWidth(0.4); c.line(x1, y_ - 1, x2, y_ - 1)

        # ════════════════════════════════════════════════════════════════════
        # HEADER AREA
        # ════════════════════════════════════════════════════════════════════
        y = PH - 8 * mm

        # "CRDB BANK BURUNDI SA" centred, bold
        bold("CRDB BANK BURUNDI SA", PW / 2, y, sz=10, align="center")
        y -= 3 * mm

        # Logo area: 26 mm tall × 40 mm wide, centred
        logo_h = 22 * mm
        logo_w = 40 * mm
        logo_x = PW / 2 - logo_w / 2
        logo_y = y - logo_h
        if os.path.exists(self.LOGO_PATH):
            c.drawImage(self.LOGO_PATH, logo_x, logo_y,
                        width=logo_w, height=logo_h, preserveAspectRatio=True)
        else:
            bx(logo_x, logo_y, logo_w, logo_h, lw=0.4)
            italic("[ Logo ]", PW / 2, logo_y + logo_h / 2 - 3, sz=8, align="center")

        # Time stamp / Processed stamp at the vertical midpoint of logo
        stamp_y = logo_y + logo_h / 2 - 3
        italic("Time stamp",       L,            stamp_y, sz=8)
        italic("Processed stamp",  R - 30 * mm,  stamp_y, sz=8)

        y = logo_y - 5 * mm

        # Main title — bold italic, centred
        bolditalic(
            "FORMULAIRE DE DEMANDE DE TRANSFERT D'ARGENT INTERNATIONAL",
            PW / 2, y, sz=9, align="center"
        )
        y -= 5 * mm

        # Subtitle
        italic("( Rempli & sign\u00e9 par le client )", PW / 2, y, sz=8, align="center")
        y -= 5 * mm

        # ════════════════════════════════════════════════════════════════════
        # "Veuillez choisir…" instruction line
        # ════════════════════════════════════════════════════════════════════
        italic("Veuillez choisir (cocher) le type de transfert:", L, y, sz=7)
        y -= 3 * mm

        # ════════════════════════════════════════════════════════════════════
        # MAIN TABLE — 2-column, bordered
        # ════════════════════════════════════════════════════════════════════
        COL_MID = L + IW / 2      # column divider x
        ROW_H   = 4.5 * mm        # standard text row height

        table_top = y
        lx = L + 1.5 * mm         # left col text x
        rx = COL_MID + 1.5 * mm   # right col text x

        # ── LEFT COLUMN ──────────────────────────────────────────────────
        ly = table_top - 3.5 * mm

        bolditalic("D\u00e9tails du donneur d'ordre:", lx, ly, sz=7)
        ly -= ROW_H
        italic("Nom " + dots(42), lx, ly, sz=7)
        ly -= ROW_H
        italic("Adresse" + dots(40), lx, ly, sz=7)
        ly -= ROW_H
        italic("B.P./Post box" + dots(22), lx, ly, sz=7)
        ly -= ROW_H
        italic("Nom de la rue" + dots(23), lx, ly, sz=7)
        ly -= ROW_H
        italic("Telephone (s)" + dots(27), lx, ly, sz=7)
        ly -= ROW_H
        italic("Email" + dots(37), lx, ly, sz=7)
        ly -= ROW_H
        italic("Ville  : BUJUMBURA Burundi", lx, ly, sz=7)
        ly -= ROW_H + 1 * mm

        bolditalic("Coordonn\u00e9es bancaires du Demandeur:", lx, ly, sz=7)
        ly -= ROW_H
        italic("No. de Compte:", lx, ly, sz=7)
        underline(lx + 22 * mm, lx + 75 * mm, ly)
        ly -= ROW_H

        italic("Intitul\u00e9 du compte:", lx, ly, sz=7)
        underline(lx + 24 * mm, lx + 75 * mm, ly)
        ly -= ROW_H
        underline(lx, lx + 40 * mm, ly)
        ly -= ROW_H + 1 * mm

        italic("Agence", lx, ly, sz=7)
        underline(lx + 11 * mm, lx + 75 * mm, ly)
        ly -= ROW_H

        left_bot = ly   # bottom of left column content

        # ── RIGHT COLUMN ─────────────────────────────────────────────────
        ry = table_top - 3.5 * mm

        bolditalic("D\u00e9tails du B\u00e9n\u00e9ficiaire", rx, ry, sz=7)
        ry -= ROW_H
        italic("Nom :" + dots(32), rx, ry, sz=7)
        ry -= ROW_H
        italic("Adresse :" + dots(28), rx, ry, sz=7)
        ry -= ROW_H
        italic("Code Postal :" + dots(20), rx, ry, sz=7)
        ry -= ROW_H
        italic("Nom de la rue :" + dots(17), rx, ry, sz=7)
        ry -= ROW_H
        italic("Telephone (s) :" + dots(20), rx, ry, sz=7)
        ry -= ROW_H
        italic("Ville:" + dots(28), rx, ry, sz=7)
        ry -= ROW_H
        italic("Pays :" + dots(30), rx, ry, sz=7)
        ry -= ROW_H + 1 * mm

        bolditalic("Coordonn\u00e9es bancaires du B\u00e9n\u00e9ficiaire: Nom de la banque:", rx, ry, sz=6.3)
        ry -= ROW_H
        underline(rx, R - 1.5 * mm, ry)
        ry -= ROW_H

        italic("SWIFT CODE /BIC.  " + dots(24), rx, ry, sz=7)
        ry -= ROW_H
        italic("Branch Name /routing No" + dots(11), rx, ry, sz=7)
        ry -= ROW_H
        italic("Account no: /IBAN:" + dots(13), rx, ry, sz=7)
        ry -= ROW_H
        bolditalic("Nom de la Banqueintermédiaire/Intermediary bank", rx, ry, sz=6.3)
        ry -= ROW_H
        italic("Name " + dots(20), rx, ry, sz=7)
        ry -= ROW_H
        italic("Country" + dots(21), rx, ry, sz=7)
        ry -= ROW_H
        italic("SWIFTCODE/BIC" + dots(22), rx, ry, sz=7)
        ry -= ROW_H

        right_bot = ry

        # table bottom = lower of the two
        table_bot = min(left_bot, right_bot) - 1.5 * mm

        # Draw outer border + vertical divider for 2-col table
        bx(L, table_bot, IW, table_top - table_bot, lw=0.7)
        vl(COL_MID, table_bot, table_top, lw=0.5)

        y = table_bot

        # ════════════════════════════════════════════════════════════════════
        # PAYMENT DETAILS SECTION (4 rows, bordered)
        # ════════════════════════════════════════════════════════════════════
        pmt_top = y   # shares top border with table above

        # Row A: "Détails du Paiement:" header
        row_a_h = 5.5 * mm
        bolditalic("D\u00e9tails du Paiement :", lx, pmt_top - 3.8 * mm, sz=7)
        hl(L, R, pmt_top - row_a_h, lw=0.5)
        y = pmt_top - row_a_h

        # Row B: Documents fournis … oui □  non □
        row_b_h = 6 * mm
        italic("Documents fournis (cochez si n\u00e9cessaire)", lx, y - 3.8 * mm, sz=7)

        # "oui" checkbox area
        oui_label_x = R - 27 * mm
        oui_box_x   = R - 20 * mm
        # thin vertical sep
        vl(R - 32 * mm, y - row_b_h, y, lw=0.3)
        italic("oui", oui_label_x, y - 3.8 * mm, sz=7)
        bx(oui_box_x, y - 5.2 * mm, 4.2 * mm, 4.2 * mm, lw=0.5)
        # "non" area
        vl(R - 13 * mm, y - row_b_h, y, lw=0.3)
        italic("non", R - 12 * mm, y - 3.8 * mm, sz=7)
        bx(R - 5 * mm, y - 5.2 * mm, 4.2 * mm, 4.2 * mm, lw=0.5)

        hl(L, R, y - row_b_h, lw=0.5)
        y -= row_b_h

        # Row C: Devise / Montant en chiffres
        row_c_h = 6 * mm
        italic("Devise:", lx, y - 3.8 * mm, sz=7)
        plain(data.get("currency", ""), lx + 15 * mm, y - 3.8 * mm, sz=7)
        vl(L + 50 * mm, y - row_c_h, y, lw=0.3)
        italic("Montant en chiffres:", L + 52 * mm, y - 3.8 * mm, sz=7)
        plain(data.get("amount_figures", ""), L + 87 * mm, y - 3.8 * mm, sz=7)
        hl(L, R, y - row_c_h, lw=0.5)
        y -= row_c_h

        # Row D: Montant en lettres
        row_d_h = 6 * mm
        italic("Montant en lettres:", lx, y - 3.8 * mm, sz=7)
        plain(data.get("amount_letters", ""), lx + 33 * mm, y - 3.8 * mm, sz=7)
        hl(L, R, y - row_d_h, lw=0.5)
        y -= row_d_h

        # Outer border for payment section
        bx(L, y, IW, pmt_top - y, lw=0.7)

        # ════════════════════════════════════════════════════════════════════
        # COST GRID TABLE (separate, with gap)
        # ════════════════════════════════════════════════════════════════════
        y -= 5 * mm
        grid_top = y

        # 4 column widths
        C1 = IW * 0.215
        C2 = IW * 0.215
        C3 = IW * 0.355   # BIF — wider with sub-cells
        C4 = IW * 0.215   # Centimes Cents

        cx1 = L
        cx2 = cx1 + C1
        cx3 = cx2 + C2
        cx4 = cx3 + C3
        # cx4 + C4 = R

        HDR_H  = 7   * mm
        DATA_H = 6.5 * mm

        # ── Header row ────────────────────────────────────────────────────
        bolditalic("Montant/Transféré",      cx1 + C1/2, grid_top - 5, sz=7, align="center")
        bolditalic("Taux de change (si )",   cx2 + C2/2, grid_top - 5, sz=7, align="center")
        bolditalic("Francs Burundais (BIF)", cx3 + C3/2, grid_top - 5, sz=7, align="center")
        bolditalic("Centimes Cents",         cx4 + C4/2, grid_top - 5, sz=7, align="center")
        hl(L, R, grid_top - HDR_H, lw=0.5)
        y = grid_top - HDR_H

        # ── Sub-cell row (small boxes inside BIF and Centimes columns) ────
        # In the original, BIF column has ~8 small cells and Centimes has ~4
        n3    = 8
        n4    = 4
        sub_h = DATA_H * 0.75
        sw3   = C3 / n3
        sw4   = C4 / n4

        # draw the sub-cells (top data row - empty amount row)
        for i in range(n3):
            bx(cx3 + i * sw3, y - sub_h, sw3, sub_h, lw=0.35)
        for i in range(n4):
            bx(cx4 + i * sw4, y - sub_h, sw4, sub_h, lw=0.35)

        hl(L, R, y - sub_h, lw=0.4)
        hl(L, R, y - DATA_H, lw=0.5)
        y -= DATA_H

        # ── Frais du Transfert rows ───────────────────────────────────────
        frais_items = ["Commission", "Autres Frais", "Total (BIF)"]

        frais_top = y
        for i, label in enumerate(frais_items):
            row_top = y
            row_bot = y - DATA_H

            if i == 0:
                bolditalic("Frais du Transfert", cx1 + 1*mm, row_top - 4.5, sz=7)

            bolditalic(label, cx2 + 1*mm, row_top - 4.5, sz=7)

            # sub-cells in BIF and Centimes columns
            for j in range(n3):
                bx(cx3 + j * sw3, row_bot, sw3, DATA_H, lw=0.35)
            for j in range(n4):
                bx(cx4 + j * sw4, row_bot, sw4, DATA_H, lw=0.35)

            hl(L, R, row_bot, lw=0.5)
            y = row_bot

        grid_bot = y

        # Outer rect + vertical col dividers
        bx(L, grid_bot, IW, grid_top - grid_bot, lw=0.7)
        for cx_ in [cx2, cx3, cx4]:
            vl(cx_, grid_bot, grid_top, lw=0.5)

        # ════════════════════════════════════════════════════════════════════
        # DISCLAIMER + SIGNATURE SECTION
        # ════════════════════════════════════════════════════════════════════
        y = grid_bot - 2.5 * mm

        # Disclaimer — small italic, one line
        disc = (
            "En effectuant ce transfert, la Banque d\u00e9gage sa responsabilit\u00e9 "
            "de cas de mutilation, interruption, omission, d'erreurs ou retards "
            "pouvant survenir lors de l'ex\u00e9cution de ce transfert."
        )
        c.setFont("Helvetica-Oblique", 6.0)
        c.drawString(L, y, disc)
        y -= 4.5 * mm

        # "Reçu à/ ..." line
        italic("Re\u00e7u \u00e0/", L, y, sz=7)
        underline(L + 14 * mm, L + 65 * mm, y)
        y -= 2 * mm

        # ── Signature box ────────────────────────────────────────────────
        sig_top = y
        sig_h   = 6 * mm
        hl(L, R, sig_top, lw=0.5)
        italic("Client/Customer Signature 1 :", lx, sig_top - 4, sz=7)
        underline(lx + 44 * mm, lx + 82 * mm, sig_top - 4)
        italic("Client/Customer Signature2 :", lx + 84 * mm, sig_top - 4, sz=7)
        underline(lx + 126 * mm, R - 1*mm, sig_top - 4)

        hl(L, R, sig_top - sig_h, lw=0.5)
        y = sig_top - sig_h

        # ── Time received row ────────────────────────────────────────────
        tr_h = 5.5 * mm
        italic("Time received", lx, y - 3.8, sz=7)
        hl(L, R, y - tr_h, lw=0.5)
        sig_box_bot = y - tr_h

        # Outer rect for sig + time received
        bx(L, sig_box_bot, IW, sig_top - sig_box_bot, lw=0.7)
        y = sig_box_bot

        # ════════════════════════════════════════════════════════════════════
        # UNIQUEMENT POUR USAGE OFFICIEL
        # ════════════════════════════════════════════════════════════════════
        y -= 6 * mm

        bold("UNIQUEMENT POUR USAGE OFFICIEL", PW / 2, y, sz=9, align="center")
        y -= 4.5 * mm
        bolditalic("Remplissé par un Agent de Banque.", PW / 2, y, sz=7.5, align="center")
        y -= 3 * mm

        # Official section box top
        off_top = y

        y -= 4 * mm
        italic("(Apr\u00e9senter pour tout renseignement \u00e0 propos de ce transfert)", lx, y, sz=7)
        y -= 5.5 * mm

        # REÇU / Date
        bolditalic("RE\u00c7U:", lx, y, sz=7)
        underline(lx + 12 * mm, lx + 48 * mm, y)
        bolditalic("Date:", lx + 50 * mm, y, sz=7)
        underline(lx + 60 * mm, R - 2*mm, y)
        y -= 5.5 * mm

        italic("Demande de transfert re\u00e7ue de:", lx + 5*mm, y, sz=7)
        underline(lx + 56 * mm, R - 2*mm, y)
        y -= 5.5 * mm

        italic("D'un montant de (Devise & Montant)", lx + 5*mm, y, sz=7)
        underline(lx + 62 * mm, R - 2*mm, y)
        y -= 5.5 * mm

        bolditalic("Bank Official's", lx, y, sz=7)
        y -= 5.5 * mm

        bolditalic("En faveur de", lx, y, sz=7)
        underline(lx + 22 * mm, lx + 76 * mm, y)
        underline(lx + 80 * mm, R - 2*mm, y)
        y -= 14 * mm

        # Oval stamp placeholder — bottom right
        oval_cx = R - 28 * mm
        oval_cy = y + 6 * mm
        oval_rw = 25 * mm
        oval_rh = 10 * mm
        c.setLineWidth(0.8)
        c.ellipse(oval_cx - oval_rw, oval_cy - oval_rh,
                  oval_cx + oval_rw, oval_cy + oval_rh,
                  stroke=1, fill=0)
        c.setFont("Helvetica-Oblique", 6.5)
        c.drawCentredString(oval_cx, oval_cy - 2.5, "signez et cachetez par")

        off_bot = y - 2 * mm

        # Outer rect for official section
        bx(L, off_bot, IW, off_top - off_bot, lw=0.7)

        # ════════════════════════════════════════════════════════════════════
        c.showPage()
        c.save()
        buf.seek(0)
        return buf.getvalue()

    # ── backward-compat stubs ────────────────────────────────────────────────
    def build_header(self, data):       return []
    def build_beneficiary(self, data):  return []
    def build_amount(self, data):       return []
    def build_sender(self, data):       return []
    def build_footer(self, data):       return []


__all__ = ["CRDBSlip"]