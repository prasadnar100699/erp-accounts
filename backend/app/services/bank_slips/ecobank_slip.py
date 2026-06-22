"""ECOBank - FUNDS TRANSFER FORM / ORDRE DE VIREMENT
Exact canvas-drawn match to the official printed form.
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

# ECOBank blue  (#1255AA approx)
BLUE = (0.07, 0.33, 0.67)
LBLUE = (0.82, 0.90, 0.97)   # light blue fill


class ECOBankSlip(BankSlipBase):
    TEMPLATE_NO  = 4
    TEMPLATE_UID = "template_0004"

    _base_dir = os.path.dirname(__file__)
    LOGO_PATH = os.path.normpath(
        os.path.join(_base_dir, '../../..', 'images', 'bank_logos', 'ecobank_logo.png')
    )

    PAGE_W = 210 * mm
    PAGE_H = 297 * mm
    LM     = 12 * mm    # left margin
    RM     = 10 * mm    # right margin

    def get_empty_data(self):
        return {
            "form_number": "639959",
            "sender_name": "", "sender_address": "", "sender_phone": "",
            "sender_email": "", "sender_account": "",
            "beneficiary_name": "", "beneficiary_address": "",
            "account_iban": "", "beneficiary_bank": "",
            "swift_bic": "", "country": "", "motif": "",
            "currency": "", "amount_figures": "", "amount_letters": "",
        }

    # ─────────────────────────────────────────────────────────────────────────
    def generate_pdf(self, data: Dict[str, Any] = None) -> bytes:
        if data is None:
            data = {}

        buf = BytesIO()
        cv  = canvas.Canvas(buf, pagesize=A4)

        PW = self.PAGE_W
        PH = self.PAGE_H
        L  = self.LM
        R  = PW - self.RM
        IW = R - L         # inner width ≈ 188 mm

        # ── primitive helpers ────────────────────────────────────────────────
        def K():   # black stroke+fill
            cv.setFillColorRGB(0, 0, 0); cv.setStrokeColorRGB(0, 0, 0)
        def B():   # blue fill, black stroke
            cv.setFillColorRGB(*BLUE);   cv.setStrokeColorRGB(0, 0, 0)
        def hl(x1, x2, yy, lw=0.4):
            K(); cv.setLineWidth(lw); cv.line(x1, yy, x2, yy)
        def vl(xx, y1, y2, lw=0.4):
            K(); cv.setLineWidth(lw); cv.line(xx, y1, xx, y2)
        def rect(x, yb, w, h, lw=0.4, stroke=True, fill=False, fc=None):
            if fc:
                cv.setFillColorRGB(*fc)
            else:
                if fill: cv.setFillColorRGB(1,1,1)
            K() if not fc else None
            cv.setStrokeColorRGB(0,0,0)
            cv.setLineWidth(lw)
            cv.rect(x, yb, w, h, stroke=1 if stroke else 0, fill=1 if fill or fc else 0)
            K()
        def frect(x, yb, w, h, fc=LBLUE, lw=0.4):
            cv.setFillColorRGB(*fc)
            cv.setStrokeColorRGB(0, 0, 0)
            cv.setLineWidth(lw)
            cv.rect(x, yb, w, h, stroke=1, fill=1)
            K()

        def plain(s, x, yy, sz=7):
            K(); cv.setFont("Helvetica", sz); cv.drawString(x, yy, s)
        def bold(s, x, yy, sz=7, bl=True, align="left"):
            if bl:
                B()
            else:
                K()
            cv.setFont("Helvetica-Bold", sz)
            if align == "center": cv.drawCentredString(x, yy, s)
            elif align == "right": cv.drawRightString(x, yy, s)
            else: cv.drawString(x, yy, s)
        def bplain(s, x, yy, sz=7):  # bold black
            K(); cv.setFont("Helvetica-Bold", sz); cv.drawString(x, yy, s)

        def dotline(x1, x2, yy):
            K(); cv.setLineWidth(0.3); cv.setDash(1, 2)
            cv.line(x1, yy, x2, yy); cv.setDash()

        def checkbox(x, yy, sz=3.5*mm):
            K(); cv.setLineWidth(0.6)
            cv.rect(x, yy - sz * 0.78, sz, sz, stroke=1, fill=0)

        def bw(s, font="Helvetica-Bold", sz=7):
            return pdfmetrics.stringWidth(s, font, sz)

        # ── label+dotline helper ─────────────────────────────────────────────
        def label_row(label, val, x, yy, x_end, sz=7, label_blue=True):
            """Draw blue-bold label then dotted line (or value) to x_end."""
            if label_blue:
                B()
            else:
                K()
            cv.setFont("Helvetica-Bold", sz)
            cv.drawString(x, yy, label)
            lw = bw(label, "Helvetica-Bold", sz)
            if val:
                K(); cv.setFont("Helvetica", sz)
                cv.drawString(x + lw + 1, yy, " " + val)
            else:
                dotline(x + lw + 2, x_end, yy - 0.8)

        # ════════════════════════════════════════════════════════════════════
        # ① HEADER BOX
        # ════════════════════════════════════════════════════════════════════
        y = PH - 8 * mm
        HDR_H = 30 * mm
        hdr_bot = y - HDR_H

        # outer border
        rect(L, hdr_bot, IW, HDR_H, lw=0.7)

        # LEFT: three title lines
        tx = L + 2 * mm
        ty = y - 5 * mm
        bold("FUNDS TRANSFER FORM",        tx, ty,       sz=10)
        bold("/ORDRE DE VIREMENT",          tx, ty-6*mm,  sz=10)
        bold("/GUSABA KURUNGIKA AMAFARANGA",tx, ty-12*mm, sz=10)

        # CENTRE: form number
        nx = L + IW * 0.40
        ny = y - 6 * mm
        bplain("N\u00b0: ",     nx, ny, sz=9)
        nw2 = bw("N\u00b0: ", "Helvetica-Bold", 9)
        bplain("639959",  nx + nw2, ny, sz=10)

        # RIGHT: logo placeholder + address
        logo_area_x = L + IW * 0.62
        logo_w = 36 * mm
        logo_h = 11 * mm
        logo_y = y - logo_h - 0.5*mm

        if os.path.exists(self.LOGO_PATH):
            cv.drawImage(self.LOGO_PATH, logo_area_x, logo_y,
                         width=logo_w, height=logo_h, preserveAspectRatio=True)
        else:
            # Stylised text — italic blue "Ecobank" + black "S.A"
            cv.setFont("Helvetica-BoldOblique", 14)
            cv.setFillColorRGB(*BLUE)
            cv.drawString(logo_area_x, y - 9*mm, "Ecobank")
            K()
            cv.setFont("Helvetica", 9)
            cv.drawString(logo_area_x + 36*mm, y - 9*mm, "S.A")

        ax = logo_area_x
        plain("6, rue de la Science, Premium house", ax, y - 15*mm, sz=7)
        plain("B.P.270 Bujumbura-Burundi",           ax, y - 19*mm, sz=7)

        # Date line (bottom-right of header)
        date_y = hdr_bot + 5*mm
        bold("Date/Igenekerezo : ", ax, date_y, sz=7)
        dw = bw("Date/Igenekerezo : ", "Helvetica-Bold", 7)
        plain("........../......../20........", ax + dw, date_y, sz=7)

        y = hdr_bot

        # ════════════════════════════════════════════════════════════════════
        # ② INSTRUCTIONS STRIP  (light-blue fill)
        # ════════════════════════════════════════════════════════════════════
        INS_H = 9 * mm
        frect(L, y - INS_H, IW, INS_H)
        plain("Please issue (Tick Appropriately) * Provide any Documentary evidence for any transfer above USD 3,000 or its equivalent /",
              L+2*mm, y - 3.5*mm, sz=6.8)
        plain("(Veuillez Cocher la case appropri\u00e9e) / (Shira akamenyetso aho kabwirizwa kuja)",
              L+2*mm, y - 7.5*mm, sz=6.8)
        y -= INS_H

        # ════════════════════════════════════════════════════════════════════
        # ③ CHECKBOX AREA  (no outer border in original — just free-floating)
        # Left col: RTGS, SWIFT, Regional collections
        # Right col: Electronic Funds Transfer, Internal Account To Account
        # ════════════════════════════════════════════════════════════════════
        CB = 3.5 * mm
        CLX = L + 3*mm           # left checkbox column x
        CRX = L + IW * 0.52     # right checkbox column x

        # ── left options ─────────────────────────────────────────────────
        oy = y - 5*mm
        checkbox(CLX, oy)
        plain("RTGS", CLX + CB + 2*mm, oy, sz=7)
        oy -= 8*mm

        checkbox(CLX, oy)
        plain("SWIFT", CLX + CB + 2*mm, oy, sz=7)
        oy -= 9*mm

        checkbox(CLX, oy)
        plain("Regional collections / collections",   CLX + CB + 2*mm, oy, sz=7)
        plain("R\u00e9gionales / Kurungika muri EAC", CLX + CB + 2*mm, oy - 4*mm, sz=7)

        chk_bot_left = oy - 7*mm

        # ── right options ─────────────────────────────────────────────────
        oy2 = y - 5*mm
        checkbox(CRX, oy2)
        plain("Electronic Funds Transfer/ Transfer des",  CRX + CB + 2*mm, oy2, sz=7)
        plain("fonds Electronic/Kurungika ukoresheje",    CRX + CB + 2*mm, oy2 - 4*mm, sz=7)
        plain("interneti",                                 CRX + CB + 2*mm, oy2 - 8*mm, sz=7)
        oy2 -= 14*mm

        checkbox(CRX, oy2)
        plain("Internal Account To Account/Compte \u00e0",   CRX + CB + 2*mm, oy2, sz=7)
        plain("Compte Interne/ Kurungika kuyindi konti",    CRX + CB + 2*mm, oy2 - 4*mm, sz=7)
        plain("muri Ecobanki",                              CRX + CB + 2*mm, oy2 - 8*mm, sz=7)

        chk_bot_right = oy2 - 10*mm

        y = min(chk_bot_left, chk_bot_right)

        # ════════════════════════════════════════════════════════════════════
        # ④ APPLICANT DETAIL ROWS  (bordered, blue-bold label + dotline)
        # ════════════════════════════════════════════════════════════════════
        STD_H = 5.5 * mm   # standard row height

        app_rows = [
            ("Applicant Name/Nom du donneur d\u2019ordre/Izina ry\u2019uwurungitse :",
             data.get("sender_name",    "")),
            ("Adress of Applicant/ Adresse du donneur d\u2019ordre/Aho akorera canke aba :",
             data.get("sender_address", "")),
            ("Telephone, Email/T\u00e9l\u00e9phone, courriel/Iterefone, email :",
             data.get("sender_phone",   "")),
            ("Debit Account n\u00b0/D\u00e9biter le compte n\u00b0/kura kuri konti nomero :",
             data.get("sender_account", "")),
            ("Debit charges to account n\u00b0/Frais \u00e0 d\u00e9biter sur le compte/Impembo ya Banki :",
             ""),
        ]

        for lbl, val in app_rows:
            rb = y - STD_H
            rect(L, rb, IW, STD_H, lw=0.4)
            label_row(lbl, val, L+2*mm, y - 3.6*mm, R - 2*mm)
            y = rb

        # ════════════════════════════════════════════════════════════════════
        # ⑤ CORRESPOND BANK CHARGES  — label row + checkbox row
        # ════════════════════════════════════════════════════════════════════
        # label row
        rb = y - STD_H
        rect(L, rb, IW, STD_H, lw=0.4)
        bold("Correspond Bank Charges be Paid by/Frais du correspondant/Uwuriha Impembo ya Banki yo hanze:",
             L+2*mm, y - 3.6*mm, sz=7)
        y = rb

        # checkbox row
        CHK_H = 6.5 * mm
        rb2 = y - CHK_H
        rect(L, rb2, IW, CHK_H, lw=0.4)
        charges = [
            ("Sender/Donneur d\u2019ordre/uwurungitse",    L + 3*mm),
            ("Beneficiairy /B\u00e9n\u00e9ficiaire/uwuyakira", L + IW*0.33 + 3*mm),
            ("Shared/ Partag\u00e9/ Bompi",                L + IW*0.66 + 3*mm),
        ]
        for lbl_c, cx_c in charges:
            checkbox(cx_c, y - 2*mm, sz=CB)
            plain(lbl_c, cx_c + CB + 1.5*mm, y - 4*mm, sz=7)
        y = rb2

        # ════════════════════════════════════════════════════════════════════
        # ⑥ AMOUNT TABLE  (5 columns, light-blue header, 2 data rows)
        # Cols: Currency | Amount | BIF amount | Rate | Total amount
        # ════════════════════════════════════════════════════════════════════
        amt_top = y
        # proportional column widths (must sum to IW)
        col_fracs = [0.13, 0.17, 0.23, 0.23, 0.24]
        col_w = [IW * f for f in col_fracs]
        col_x = [L + sum(col_w[:i]) for i in range(5)]

        AMT_HDR_H  = 13 * mm
        AMT_DATA_H =  6 * mm

        # Header: light-blue fill rectangles
        for i in range(5):
            frect(col_x[i], amt_top - AMT_HDR_H, col_w[i], AMT_HDR_H)

        # Header text (3 lines max, centred in each col)
        hdr_txt = [
            ["Currency/Devise/", "Ubwoko bw\u2019amafaranga", ""],
            ["Amount/Montant/",  "Igitigiri", ""],
            ["BIF amount/Montant en", "FBU/igitigiri mu marundi", ""],
            ["Rate/Cours/Igiciro",    "kw\u2019ifarangarimwe ry\u2019agaciro", ""],
            ["Total amount/",         "Montant total/",    "Amafaranga arishwe"],
        ]
        for i, lines in enumerate(hdr_txt):
            mx = col_x[i] + col_w[i]/2
            B(); cv.setFont("Helvetica-Bold", 6.3)
            ys = [amt_top - 4.5*mm, amt_top - 8.5*mm, amt_top - 12*mm]
            for j, ln in enumerate(lines):
                if ln:
                    cv.drawCentredString(mx, ys[j], ln)

        # vertical dividers inside header
        for i in range(1, 5):
            vl(col_x[i], amt_top - AMT_HDR_H, amt_top, lw=0.4)

        hl(L, R, amt_top - AMT_HDR_H, lw=0.4)
        y = amt_top - AMT_HDR_H

        # Data row 1
        dr1_bot = y - AMT_DATA_H
        rect(L, dr1_bot, IW, AMT_DATA_H, lw=0.4)
        for i in range(1, 5):
            vl(col_x[i], dr1_bot, y, lw=0.4)
        plain(data.get("currency",      ""), col_x[0]+2*mm, y-4*mm, sz=7)
        plain(data.get("amount_figures",""), col_x[1]+2*mm, y-4*mm, sz=7)
        y = dr1_bot

        # Data row 2
        dr2_bot = y - AMT_DATA_H
        rect(L, dr2_bot, IW, AMT_DATA_H, lw=0.4)
        for i in range(1, 5):
            vl(col_x[i], dr2_bot, y, lw=0.4)
        y = dr2_bot

        # outer border over whole table
        rect(L, y, IW, amt_top - y, lw=0.5)

        # ════════════════════════════════════════════════════════════════════
        # ⑦ AMOUNT IN WORDS  (single bordered row)
        # ════════════════════════════════════════════════════════════════════
        AWH = 5.5 * mm
        rect(L, y - AWH, IW, AWH, lw=0.4)
        lbl_aw = "Amount in Words/Montant en toutes lettres/Igitigiri mu majambo : "
        bold(lbl_aw, L+2*mm, y - 3.8*mm, sz=7)
        aw_val = data.get("amount_letters", "")
        aw_lw  = bw(lbl_aw, "Helvetica-Bold", 7)
        if aw_val:
            plain(aw_val, L+2*mm+aw_lw+1, y-3.8*mm, sz=7)
        else:
            dotline(L+2*mm+aw_lw+2, R-2*mm, y-3.8*mm-0.8)
        y -= AWH

        # ════════════════════════════════════════════════════════════════════
        # ⑧ BENEFICIARY ROWS (full-width, 4 rows)
        # ════════════════════════════════════════════════════════════════════
        ben_rows = [
            ("Beneficiary Name/Nom du B\u00e9n\u00e9ficiaire/Izina ry\u2019uwurugikiwwe amafaranga :",
             data.get("beneficiary_name",    "")),
            ("Beneficiary Adress/Addrese du B\u00e9n\u00e9ficiaire/Aho uwurugikiwwe amafaranga aba :",
             data.get("beneficiary_address", "")),
            ("Benifiaciairy Account No/No du Compte du B\u00e9n\u00e9ficiaire/inomero ya Konte y\u2019uwurugikiwwe :",
             data.get("account_iban",        "")),
            ("IBAN :", ""),
        ]
        for lbl, val in ben_rows:
            rb = y - STD_H
            rect(L, rb, IW, STD_H, lw=0.4)
            label_row(lbl, val, L+2*mm, y - 3.6*mm, R - 2*mm)
            y = rb

        # ════════════════════════════════════════════════════════════════════
        # ⑨ SPLIT SECTION
        #   LEFT  (60 % width): 8 beneficiary bank fields
        #   RIGHT (40 % width): 10-row official checklist
        #
        # The right column has TWO sub-columns:
        #   • label text (≈70 % of right width)
        #   • empty stamp/tick box (≈30 % of right width)
        # ════════════════════════════════════════════════════════════════════
        SPLIT = L + IW * 0.595   # vertical divider x

        # ── Right checklist rows ─────────────────────────────────────────
        chk_items = [
            "Signature (Verified by/\nSignature V\u00e9rifier par/\numukono wasuzumwe na",
            "Available Account Balance/Solde\nDisponible dans le Compte/\nAmafaranga Ari kuri Konti",
            "Approved by/Autoris\u00e9 par/\nvyemejwe na",
            "Signature of inputer officer/\nSignature d\u2019agent/Umukono\ny\u2019umukozi wa banki",
            "Account Position/Position du\nCompte/Aho iKonti Igeze",
            "Authorizer/Autoris\u00e9r/\nVyemejwe",
            "Check for fax indemnity",
            "AML Checked/AML V\u00e9rifier/\nAML Yasuzumwe",
            "Call back checked",
            "Call back date and time",
        ]

        RIGHT_W    = R - SPLIT
        TICK_W     = RIGHT_W * 0.28   # width of right tick/stamp sub-column
        LABEL_W    = RIGHT_W - TICK_W
        TICK_X     = SPLIT + LABEL_W   # x of tick column divider
        # Right checklist — variable row heights based on number of lines
        # Items with 3 lines get taller rows
        CHK_ROW_SINGLE = 6.5 * mm
        CHK_ROW_DOUBLE = 8.5 * mm
        CHK_ROW_TRIPLE = 11.5 * mm

        def chk_row_h(item):
            n = len(item.split("\n"))
            if n == 1: return CHK_ROW_SINGLE
            if n == 2: return CHK_ROW_DOUBLE
            return CHK_ROW_TRIPLE

        TOTAL_RIGHT_H = sum(chk_row_h(it) for it in chk_items)
        RIGHT_BOT     = y - TOTAL_RIGHT_H

        # Draw right section outer border
        rect(SPLIT, RIGHT_BOT, RIGHT_W, TOTAL_RIGHT_H, lw=0.5)
        # vertical divider between label and tick box
        vl(TICK_X, RIGHT_BOT, y, lw=0.4)

        cur_y = y
        for i, item in enumerate(chk_items):
            rh     = chk_row_h(item)
            row_top = cur_y
            row_bot = cur_y - rh
            if i > 0:
                hl(SPLIT, R, row_top, lw=0.4)

            lines = item.split("\n")
            n = len(lines)
            # vertically centre text in row
            text_block_h = n * 3.2 * mm
            start_y = row_top - (rh - text_block_h) / 2 - 2.5*mm
            for j, ln in enumerate(lines):
                plain(ln, SPLIT + 1.5*mm, start_y - j * 3.2*mm, sz=5.5)

            cur_y = row_bot

        # ── Left split fields ────────────────────────────────────────────
        # 8 fields must collectively fill TOTAL_RIGHT_H
        # First field is taller (2 text lines: "Beneficairy Bank Name... /\n iyarungikwe :")
        # Remaining 7 are equal single-line rows

        TALL_H     = chk_row_h(chk_items[0]) + chk_row_h(chk_items[1])  # "Bank Name" spans 2 right rows
        SINGLE_H   = (TOTAL_RIGHT_H - TALL_H) / 7   # remaining 7 fields

        left_fields = [
            # (label_line1, label_line2_or_None, value)
            ("Beneficairy Bank Name/ Nom de la banque b\u00e9n\u00e9ficiaire/Izina rya banki",
             "iyarungikwe :",
             data.get("beneficiary_bank", ""),
             TALL_H),
            ("Branche/Agence/Ishami :",             None, "", SINGLE_H),
            ("Bank code/Code Banque/ Ikode ya Banki :", None, "", SINGLE_H),
            ("Branch code/ Code guichet/Ikode y\u2019ishami :", None, "", SINGLE_H),
            ("RIB :",                                None, "", SINGLE_H),
            ("Swift Code /Code Swift/ ikode Swift ya Banki :",
             None, data.get("swift_bic", ""), SINGLE_H),
            ("Routing Number/No du Routing/ Nomero ya Routing :",
             None, "", SINGLE_H),
            ("Details of payment/Motif de Paiement/Imvo y\u2019irungikwa :",
             None, data.get("motif", ""), SINGLE_H),
        ]

        ly = y
        for lbl1, lbl2, val, rh in left_fields:
            rb = ly - rh
            rect(L, rb, SPLIT - L, rh, lw=0.4)

            if lbl2:
                # two-line label
                ty_top = ly - rh * 0.28
                bold(lbl1, L+2*mm, ty_top, sz=7)
                ty_bot = ty_top - 4*mm
                bold(lbl2, L+2*mm, ty_bot, sz=7)
                lw_bot = bw(lbl2, "Helvetica-Bold", 7)
                if val:
                    plain(" " + val, L+2*mm+lw_bot+1, ty_bot, sz=7)
                else:
                    dotline(L+2*mm+lw_bot+2, SPLIT-2*mm, ty_bot-0.8)
            else:
                ty_m = ly - rh * 0.42
                label_row(lbl1, val, L+2*mm, ty_m, SPLIT-2*mm)

            ly = rb

        LEFT_BOT = ly   # should == RIGHT_BOT  (both = y - TOTAL_RIGHT_H)

        # ════════════════════════════════════════════════════════════════════
        # ⑩ AUTHORIZED SIGNATURE  (full-width row below split)
        # ════════════════════════════════════════════════════════════════════
        common_bot = min(LEFT_BOT, RIGHT_BOT)
        SIG_TOP    = common_bot
        SIG_H      = 18 * mm
        SIG_BOT    = SIG_TOP - SIG_H

        rect(L, SIG_BOT, IW, SIG_H, lw=0.5)

        # label
        bold("Authorized Signature (S) /Signature Autoris\u00e9/Umukono",
             L+2*mm, SIG_TOP - 4.5*mm, sz=7)

        # two signature boxes side by side (left half of row)
        BX_W = (SPLIT - L - 6*mm) * 0.46
        BX_H = SIG_H - 7*mm
        BX_Y = SIG_BOT + 1.5*mm
        rect(L+2*mm,            BX_Y, BX_W, BX_H, lw=0.5)
        rect(L+2*mm+BX_W+3*mm, BX_Y, BX_W, BX_H, lw=0.5)

        y = SIG_BOT

        # ════════════════════════════════════════════════════════════════════
        # ⑪ LEGAL DISCLAIMERS  (2-column block)
        # ════════════════════════════════════════════════════════════════════
        LEGAL_H   = 50 * mm
        LEGAL_BOT = y - LEGAL_H

        rect(L, LEGAL_BOT, IW, LEGAL_H, lw=0.5)
        vl(L + IW/2, LEGAL_BOT, y, lw=0.4)

        left_legal_paras = [
            ["-La Banque n\u2019est pas responsable de toute erreur, retards ou",
             "omissions qui peuvent se produire dans la transmission de",
             "ces renseignements. / Banki ntizofatwa ku makosa ashobora",
             "kubonekera mu gucerwa canke kubitandistwe aha hejuru./",
             "The Bank is not liable for any mistake, delays or omissions",
             "occured in the transmission of the instructions."],
            [],  # spacer
            ["-Pour le transfert de plus de 3,000$, les pi\u00e8ces justificatives",
             "seront n\u00e9cessaires, par exemple la facture proforma etc / Ku",
             "barungika amafaranga arenga amadolari 3000,Harakenerwa",
             "ivyangombwa nka Fagitire nibindi\u2026/For the transfer of USD",
             "3,000 or above, Supporting documents will be required,",
             "eg: proforma invoice\u2026.etc/"],
            [],  # spacer
            ["-Nous avons lu les conditions et acceptons d\u2019en assumer les",
             "cons\u00e9quences./Imyuma yo gusoma no gutahura ivyandistwe.",
             "Ndemeye ko mukora ivyavuzwe hejuru kuri konti yanje kandi",
             "nishinze ingaruka zavyo zose / I/We have read terms and",
             "conditions and agree to be bouced by them\u2026"],
        ]

        right_legal_paras = [
            ["-La banque n\u2019est pas responsable d\u2019erreur d\u2019interpr\u00e9tation",
             "par la banque correspondante en effectuant les instructions",
             "de paiement. / Banki ntizofatwa Ku makosa y\u2019ukudatomoke-",
             "rwa kwa Banki yo hanze mu gihe c\u2019irungikwa / The Bank is",
             "not liable for any misinterpretation in collecting the payment",
             "instruction by the correspondant bank"],
            [],
            ["-Pour le transfert de plus de 5,000$, en plus des pi\u00e8ces justi-",
             "ficatives, une licence d\u2019Importation est obligatoire/Ku barungika",
             "amafaranga agera canke ikarenza amadolari 5000 Harakenerwwa",
             "Licence d\u2019Importation iri kumwe n\u2019ivyangombwa nka Fagitire",
             "nibindi\u2026/For the transfer of USD 5000 or above,Supporting",
             "documents will be required in additional of the Importation",
             "licence"],
        ]

        def draw_legal(paras, x0, y0, x1):
            cy = y0 - 2.5*mm
            for para in paras:
                if not para:        # spacer
                    cy -= 2.5*mm; continue
                for line in para:
                    if cy < LEGAL_BOT + 1*mm: break
                    K(); cv.setFont("Helvetica", 5.8)
                    cv.drawString(x0 + 1.5*mm, cy, line)
                    cy -= 3.4*mm

        draw_legal(left_legal_paras,  L,        y, L + IW/2)
        draw_legal(right_legal_paras, L + IW/2, y, R)

        # ════════════════════════════════════════════════════════════════════
        cv.showPage()
        cv.save()
        buf.seek(0)
        return buf.getvalue()

    # backward-compat stubs
    def build_header(self, data):       return []
    def build_beneficiary(self, data):  return []
    def build_amount(self, data):       return []
    def build_sender(self, data):       return []
    def build_footer(self, data):       return []


__all__ = ["ECOBankSlip"]