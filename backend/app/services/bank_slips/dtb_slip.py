"""DTB - Ordre de Paiement - pinpoint accurate match to target layout"""

from io import BytesIO
from typing import Dict, Any
import os

from reportlab.pdfgen import canvas
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics


class BankSlipBase:
    pass


class DTBSlip(BankSlipBase):
    def get_empty_data(self):
        return {
            "agence": "",
            "date": "",
            "devise": "",
            "montant_chiffres": "",
            "montant_lettres": "",
            "donneur_nom": "",
            "donneur_adresse": "",
            "donneur_tel": "",
            "ben_nom": "",
            "ben_adresse": "",
            "ben_tel": "",
            "banque_ben": "",
            "swift": "",
            "compte_ben": "",
            "message_ben": "",
            "iban": "",
            "debit_transfert": "",
            "debit_frais": ""
        }

    TEMPLATE_NO = 5
    TEMPLATE_UID = "template_0005"

    _base_dir = os.path.dirname(__file__)
    LOGO_PATH = os.path.normpath(os.path.join(
        _base_dir, '../../..', 'images', 'bank_logos', 'dtb_logo.png'))

    # Landscape A4
    PAGE_WIDTH  = 297 * mm
    PAGE_HEIGHT = 210 * mm

    MARGIN = 6 * mm
    LEFT   = MARGIN
    RIGHT  = PAGE_WIDTH  - MARGIN
    TOP    = PAGE_HEIGHT - MARGIN
    BOTTOM = MARGIN


    def generate_pdf(self, data: Dict[str, Any] = None) -> bytes:
        if data is None:
            data = {}

        buffer = BytesIO()
        c = canvas.Canvas(buffer, pagesize=(self.PAGE_WIDTH, self.PAGE_HEIGHT))
        c.setStrokeColorRGB(0, 0, 0)
        c.setFillColorRGB(0, 0, 0)

        L  = self.LEFT
        R  = self.RIGHT
        T  = self.TOP
        B  = self.BOTTOM
        W  = R - L   # inner width  ≈ 285 mm
        H  = T - B   # inner height ≈ 198 mm

        FB   = ('Helvetica-Bold', 9)
        FN   = ('Helvetica', 8.5)
        FSM  = ('Helvetica', 7.5)
        CB   = 3.0 * mm   # checkbox side

        split_x = L + W * 0.648

        HDR   = 12.0 * mm   # Row-0: header
        R_CB  =  6.2 * mm   # Row-1 and Row-19: checkbox rows
        R_DEV =  9.0 * mm   # Row-2: Devise/Montant (taller, has box)
        R_STD =  8.22 * mm  # standard rows (19 of them) — fills page exactly
        R_SIG =  8.5 * mm   # bottom signature row

        y = T
        r0t = y;  r0b = y - HDR;   y = r0b
        r1t = y;  r1b = y - R_CB;  y = r1b
        r2t = y;  r2b = y - R_DEV; y = r2b
        r3t = y;  r3b = y - R_STD; y = r3b
        body_rows = []
        for _ in range(7):
            rt = y; rb = y - R_STD; y = rb
            body_rows.append((rt, rb))
        r11t = y; r11b = y - R_STD; y = r11b
        r12t = y; r12b = y - R_STD; y = r12b
        r13t = y; r13b = y - R_STD; y = r13b
        r14t = y; r14b = y - R_STD; y = r14b
        r15t = y; r15b = y - R_STD; y = r15b
        r16t = y; r16b = y - R_STD; y = r16b
        r17t = y; r17b = y - R_STD; y = r17b
        r18t = y; r18b = y - R_STD; y = r18b
        r19t = y; r19b = y - R_CB;  y = r19b
        r20t = y; r20b = y - R_STD; y = r20b
        r21t = y; r21b = y - R_STD; y = r21b
        r22t = y;  r22b = B

        init_t = r11t
        init_b = r13b   # spans 3 rows: 11, 12, 13
        auto_t = r14t
        auto_b = r16b   # spans 3 rows: 14, 15, 16
        legal_t = r19t
        legal_b = r22b  # extends all the way to bottom border

        c.setLineWidth(1.0)
        c.rect(L, B, W, H)
        c.setLineWidth(0.5)

        def hline(x1, x2, y_):
            c.line(x1, y_, x2, y_)

        def vline(x_, y1, y2):
            c.line(x_, y1, x_, y2)

        def label_line(lbl, x_start, y_text, x_end, font=FB):
            c.setFont(*font)
            c.drawString(x_start, y_text, lbl)
            lw = pdfmetrics.stringWidth(lbl, *font)
            c.line(x_start + lw + 2, y_text - 1.2, x_end, y_text - 1.2)

        def row_mid(rt, rb, frac=0.60):
            return rt - (rt - rb) * frac

        # Helper for wrapped text drawing
        def draw_wrapped_text(text, x, y, max_width, font_name, font_size, leading=10):
            c.setFont(font_name, font_size)
            from reportlab.pdfbase.pdfmetrics import stringWidth
            words = text.split()
            line = ""
            lines = []
            for word in words:
                test_line = line + (" " if line else "") + word
                if stringWidth(test_line, font_name, font_size) > max_width and line:
                    lines.append(line)
                    line = word
                else:
                    line = test_line
            if line:
                lines.append(line)
            for i, l in enumerate(lines):
                c.drawString(x, y - i * leading, l)

        # ...existing code...

        # Insert mapped data fields at correct positions
        # ROW 0 – HEADER (full width)
        hline(L, R, r0b)
        logo_w = 20 * mm
        c.setLineWidth(1.5)
        c.rect(L, r0b, logo_w, HDR)
        c.setLineWidth(0.5)
        c.setFont('Helvetica-Bold', 14)
        c.drawString(L + 1.5*mm, r0b + 8.0*mm, "DTB")
        c.setFont('Helvetica-Bold', 6.5)
        c.drawString(L + 1.5*mm, r0b + 5.5*mm, "DIAMOND")
        c.drawString(L + 1.5*mm, r0b + 3.5*mm, "TRUST")
        c.drawString(L + 1.5*mm, r0b + 1.5*mm, "BANK")
        titre_x = L + logo_w + (split_x - L - logo_w) * 0.42
        c.setFont('Helvetica-Bold', 13)
        c.drawCentredString(titre_x, r0b + 4.5*mm, "ORDRE DE PAIEMENT")
        agence_x = titre_x + 42*mm
        c.setFont(*FB)
        c.drawString(agence_x, r0b + 4.5*mm, "Agence")
        aw = pdfmetrics.stringWidth("Agence", *FB)
        hline(agence_x + aw + 2, R - 3*mm, r0b + 3.8*mm)
        # Agence value (right after label, no overlap)
        c.setFont(*FB)
        agence_label = "Agence"
        aw = pdfmetrics.stringWidth(agence_label, *FB)
        c.setFont(*FN)
        agence_val = str(data.get("agence", ""))
        c.drawString(agence_x + aw + 16, r0b + 4.5*mm, agence_val)

        # ROW 1 – Date
        date_x = L + 128*mm
        c.setFont(*FB)
        c.drawString(date_x, row_mid(r1t, r1b, 0.55) + CB / 2 - 1.0, "Date")
        dw = pdfmetrics.stringWidth("Date", *FB)
        hline(date_x + dw + 2, R - 3*mm, row_mid(r1t, r1b, 0.55) + CB / 2 - 1.8)
        # Date value (right after label, no overlap)
        c.setFont(*FB)
        dw = pdfmetrics.stringWidth("Date", *FB)
        c.setFont(*FN)
        date_val = str(data.get("date", ""))
        c.drawString(date_x + dw + 16, row_mid(r1t, r1b, 0.55) + CB / 2 - 1.0, date_val)

        # ROW 2 – Devise / Montant en chiffres
        c.setFont(*FB)
        devise_label = "Devise"
        dlw = pdfmetrics.stringWidth(devise_label, *FB)
        c.setFont(*FN)
        devise_val = str(data.get("devise", ""))
        c.drawString(L + 2*mm + dlw + 18, row_mid(r2t, r2b), devise_val)
        c.setFont(*FB)
        mont_label = "Montant en chiffres"
        mlw = pdfmetrics.stringWidth(mont_label, *FB)
        c.setFont(*FN)
        montant_chiffres_val = str(data.get("montant_chiffres", ""))
        c.drawString(L + 49*mm + mlw + 18, row_mid(r2t, r2b), montant_chiffres_val)

        # ROW 3 – Montant en lettres
        c.setFont(*FB)
        lettres_label = "Montant en lettres"
        llw = pdfmetrics.stringWidth(lettres_label, *FB)
        c.setFont(*FN)
        montant_lettres_val = str(data.get("montant_lettres", ""))
        c.drawString(L + 2*mm + llw + 18, row_mid(r3t, r3b), montant_lettres_val)

        # Donneur d'ordre section
        c.setFont(*FB)
        nom_label = "Nom"
        nomlw = pdfmetrics.stringWidth(nom_label, *FB)
        c.setFont(*FN)
        c.drawString(L + 2*mm + nomlw + 18, row_mid(body_rows[1][0], body_rows[1][1]), str(data.get("donneur_nom", "")))
        adr_label = "Adresse"
        adrlw = pdfmetrics.stringWidth(adr_label, *FB)
        c.drawString(L + 2*mm + adrlw + 18, row_mid(body_rows[2][0], body_rows[2][1]), str(data.get("donneur_adresse", "")))
        tel_label = "N° de téléphone"
        tellw = pdfmetrics.stringWidth(tel_label, *FB)
        c.drawString(L + 2*mm + tellw + 18, row_mid(body_rows[3][0], body_rows[3][1]), str(data.get("donneur_tel", "")))

        # Bénéficiaire section
        c.setFont(*FB)
        ben_nom_label = "Nom"
        ben_nomlw = pdfmetrics.stringWidth(ben_nom_label, *FB)
        c.setFont(*FN)
        c.drawString(L + 2*mm + ben_nomlw + 18, row_mid(body_rows[5][0], body_rows[5][1]), str(data.get("ben_nom", "")))
        ben_adr_label = "Adresse"
        ben_adrlw = pdfmetrics.stringWidth(ben_adr_label, *FB)
        c.drawString(L + 2*mm + ben_adrlw + 18, row_mid(body_rows[6][0], body_rows[6][1]), str(data.get("ben_adresse", "")))
        ben_tel_label = "N° de téléphone"
        ben_tellw = pdfmetrics.stringWidth(ben_tel_label, *FB)
        c.drawString(L + 2*mm + ben_tellw + 18, row_mid(r11t, r11b), str(data.get("ben_tel", "")))

        # Banque Bénéficiaire (always DTB for DTB slip)
        c.setFont(*FB)
        banque_label = "Banque Bénéficiaire"
        banquelw = pdfmetrics.stringWidth(banque_label, *FB)
        c.setFont(*FN)
        c.drawString(L + 2*mm + banquelw + 18, row_mid(r12t, r12b), "DTB")

        # Code Swift
        c.setFont(*FB)
        swift_label = "Code Swift"
        swiftlw = pdfmetrics.stringWidth(swift_label, *FB)
        c.setFont(*FN)
        c.drawString(L + 2*mm + swiftlw + 18, row_mid(r13t, r13b), str(data.get("swift", "")))

        # Numéro Compte Bénéficiaire
        c.setFont(*FB)
        compte_label = "Numéro de Compte du Bénéficiaire"
        comptelw = pdfmetrics.stringWidth(compte_label, *FB)
        c.setFont(*FN)
        c.drawString(L + 2*mm + comptelw + 18, row_mid(r14t, r14b), str(data.get("compte_ben", "")))

        # Message au Bénéficiaire
        c.setFont(*FB)
        msg_label = "Message au Bénéficiaire"
        msglw = pdfmetrics.stringWidth(msg_label, *FB)
        c.setFont(*FN)
        c.drawString(L + 2*mm + msglw + 18, row_mid(r15t, r15b), str(data.get("message_ben", "")))

        # Nom et Adresse Banque Intermédiaire (only if present)
        c.setFont(*FB)
        inter_label = "Nom et Adresse de la Banque Intermédiaire avec Code Swift"
        interlw = pdfmetrics.stringWidth(inter_label, *FB)
        c.setFont(*FN)
        banque_inter_val = str(data.get("banque_intermediaire", ""))
        if banque_inter_val:
            draw_wrapped_text(banque_inter_val, L + 2*mm + interlw + 18, row_mid(r16t, r16b), split_x - (L + 2*mm + interlw + 20), FN[0], FN[1], leading=9)

        # Code IBAN
        c.setFont(*FB)
        iban_label = "Code IBAN"
        ibanlw = pdfmetrics.stringWidth(iban_label, *FB)
        c.setFont(*FN)
        c.drawString(L + 2*mm + ibanlw + 18, row_mid(r17t, r17b), str(data.get("iban", "")))

        # Numéro compte à Débiter pour le transfert
        c.setFont(*FB)
        d1 = "Numéro de compte à Débiter pour le transfert"
        d1w = pdfmetrics.stringWidth(d1, *FB)
        c.setFont(*FN)
        c.drawString(L + 2*mm + CB + d1w + 18, row_mid(r20t, r20b, 0.55) + CB / 2 - 1.0, str(data.get("debit_transfert", "")))

        # Numéro compte à Débiter pour les frais
        c.setFont(*FB)
        d2 = "Numéro de compte à Débiter pour les frais"
        d2w = pdfmetrics.stringWidth(d2, *FB)
        c.setFont(*FN)
        c.drawString(L + 2*mm + CB + d2w + 18, row_mid(r21t, r21b, 0.55) + CB / 2 - 1.0, str(data.get("debit_frais", "")))

        # ...existing code...

        # ════════════════════════════════════════════════════════════════════
        # ROW 1 – Checkboxes + Date  (full width)
        # ════════════════════════════════════════════════════════════════════
        hline(L, R, r1b)

        cb_y = row_mid(r1t, r1b, 0.55) + CB / 2
        c.setFont(*FN)
        for lbl, dx in [("Transfert Local",    0),
                         ("Transfert Extérieur", 38*mm),
                         ("Chèque certifié",     79*mm)]:
            bx = L + 2*mm + dx
            c.rect(bx, cb_y - CB, CB, CB)
            c.drawString(bx + CB + 1.5, cb_y - 1.0, lbl)

        date_x = L + 128*mm
        c.setFont(*FB)
        c.drawString(date_x, cb_y - 1.0, "Date")
        dw = pdfmetrics.stringWidth("Date", *FB)
        hline(date_x + dw + 2, R - 3*mm, cb_y - 1.8)

        # ════════════════════════════════════════════════════════════════════
        # ROW 2 – Devise / Montant  (left) | RÉSERVÉ header (right)
        # The vertical divider line starts here at r2t
        # ════════════════════════════════════════════════════════════════════
        hline(L, R, r2b)
        # Vertical divider from r2t down to auto_b (end of Autorisé par box)
        vline(split_x, r2t, auto_b)

        lbl_y2 = row_mid(r2t, r2b)
        c.setFont(*FB)
        c.drawString(L + 2*mm, lbl_y2, "Devise")
        dw2 = pdfmetrics.stringWidth("Devise", *FB)
        hline(L + 2*mm + dw2 + 2, L + 47*mm, lbl_y2 - 1.2)

        # Montant en chiffres box
        mont_bx = L + 49*mm
        mont_h  = (r2t - r2b) * 0.60
        c.rect(mont_bx, r2b + 1.5, split_x - mont_bx - 2, mont_h)
        c.drawString(mont_bx + 1*mm, lbl_y2, "Montant en chiffres")

        # RÉSERVÉ A LA BANK header (right column)
        c.setFont('Helvetica-Bold', 10)
        c.drawCentredString(split_x + (R - split_x) / 2,
                            row_mid(r2t, r2b), "RÉSERVÉ A LA BANK")

        # ════════════════════════════════════════════════════════════════════
        # ROW 3 – Montant en lettres
        # ════════════════════════════════════════════════════════════════════
        hline(L, split_x, r3b)

        label_line("Montant en lettres", L + 2*mm, row_mid(r3t, r3b),
                   split_x - 2*mm)

        # ════════════════════════════════════════════════════════════════════
        # ROWS 4-10 – left body  +  right reserved fields (7 rows)
        # ════════════════════════════════════════════════════════════════════
        left_defs = [
            ("Donneur d'ordre", False),
            ("Nom",             True),
            ("Adresse",         True),
            ("N° de téléphone", True),
            ("Bénéficiaire",    False),
            ("Nom",             True),
            ("Adresse",         True),
        ]
        res_labels = [
            "Référence N°",
            "Montant",
            "Taux de change",
            "Contre valeur en BIF",
            "Commission",
            "Autres frais",
            "Total",
        ]

        for (rt, rb), (lbl, has_ul), res_lbl in zip(
                body_rows, left_defs, res_labels):

            hline(L, split_x, rb)
            hline(split_x, R, rb)

            ty = row_mid(rt, rb)
            c.setFont(*FB)
            c.drawString(L + 2*mm, ty, lbl)
            if has_ul:
                lw = pdfmetrics.stringWidth(lbl, *FB)
                hline(L + 2*mm + lw + 2, split_x - 2*mm, ty - 1.2)

            # right reserved label + line
            c.setFont(*FB)
            c.drawString(split_x + 2*mm, ty, res_lbl)
            rw = pdfmetrics.stringWidth(res_lbl, *FB)
            hline(split_x + 2*mm + rw + 2, R - 2*mm, ty - 1.2)

        # ════════════════════════════════════════════════════════════════════
        # ROW 11 – N° de téléphone (bénéficiaire)
        #          Right = top of "Initié par" box
        # ════════════════════════════════════════════════════════════════════
        hline(L, split_x, r11b)

        ty11 = row_mid(r11t, r11b)
        label_line("N° de téléphone", L + 2*mm, ty11, split_x - 2*mm)

        # "Initié par" box  (spans rows 11-13 on right)
        c.rect(split_x, init_b, R - split_x, init_t - init_b)
        c.setFont(*FB)
        c.drawString(split_x + 2*mm,
                     init_t - (init_t - init_b) * 0.18,
                     "Initié par")

        # ════════════════════════════════════════════════════════════════════
        # ROW 12 – Banque Bénéficiaire
        # ════════════════════════════════════════════════════════════════════
        hline(L, split_x, r12b)
        label_line("Banque Bénéficiaire", L + 2*mm,
                   row_mid(r12t, r12b), split_x - 2*mm)

        # ════════════════════════════════════════════════════════════════════
        # ROW 13 – Code Swift
        # ════════════════════════════════════════════════════════════════════
        hline(L, split_x, r13b)
        label_line("Code Swift", L + 2*mm,
                   row_mid(r13t, r13b), split_x - 2*mm)

        # "Autorisé par" box (spans rows 14-16 on right)
        c.rect(split_x, auto_b, R - split_x, auto_t - auto_b)
        c.setFont(*FB)
        c.drawString(split_x + 2*mm,
                     auto_t - (auto_t - auto_b) * 0.18,
                     "Autorisé par")

        # ════════════════════════════════════════════════════════════════════
        # ROWS 14-17 – remaining left body (NO right reserved column)
        # ════════════════════════════════════════════════════════════════════
        for rt, rb, lbl in [
            (r14t, r14b, "Numéro de Compte du Bénéficiaire"),
            (r15t, r15b, "Message au Bénéficiaire"),
            (r16t, r16b, "Nom et Adresse de la Banque Intermédiaire avec Code Swift"),
            (r17t, r17b, "Code IBAN"),
        ]:
            hline(L, split_x, rb)
            label_line(lbl, L + 2*mm, row_mid(rt, rb), split_x - 2*mm)

        # ════════════════════════════════════════════════════════════════════
        # ROW 18 – Tous les frais…
        # ════════════════════════════════════════════════════════════════════
        hline(L, split_x, r18b)
        c.setFont(*FB)
        c.drawString(L + 2*mm, row_mid(r18t, r18b),
                     "Tous les frais de la Banque correspondante sont à charge du")

        # ════════════════════════════════════════════════════════════════════
        # ROW 19 – Donneur d'ordre / Bénéficiaire checkboxes
        # ════════════════════════════════════════════════════════════════════
        hline(L, split_x, r19b)

        cb2y = row_mid(r19t, r19b, 0.55) + CB / 2
        c.setFont(*FN)
        for lbl, dx in [("Donneur d'ordre", 0), ("Bénéficiaire", 50*mm)]:
            bx = L + 2*mm + dx
            c.rect(bx, cb2y - CB, CB, CB)
            c.drawString(bx + CB + 1.5, cb2y - 1.0, lbl)

        # ════════════════════════════════════════════════════════════════════
        # ROW 20 – Numéro compte Débiter transfert
        # ════════════════════════════════════════════════════════════════════
        hline(L, split_x, r20b)

        cb3y = row_mid(r20t, r20b, 0.55) + CB / 2
        c.rect(L + 2*mm, cb3y - CB, CB, CB)
        c.setFont(*FB)
        d1 = "Numéro de compte à Débiter pour le transfert"
        c.drawString(L + 2*mm + CB + 2, cb3y - 1.0, d1)
        d1w = pdfmetrics.stringWidth(d1, *FB)
        hline(L + 2*mm + CB + 2 + d1w + 2, split_x - 2*mm, cb3y - 1.8)

        # ════════════════════════════════════════════════════════════════════
        # ROW 21 – Numéro compte Débiter frais
        # ════════════════════════════════════════════════════════════════════
        hline(L, split_x, r21b)

        cb4y = row_mid(r21t, r21b, 0.55) + CB / 2
        c.rect(L + 2*mm, cb4y - CB, CB, CB)
        c.setFont(*FB)
        d2 = "Numéro de compte à Débiter pour les frais"
        c.drawString(L + 2*mm + CB + 2, cb4y - 1.0, d2)
        d2w = pdfmetrics.stringWidth(d2, *FB)
        hline(L + 2*mm + CB + 2 + d2w + 2, split_x - 2*mm, cb4y - 1.8)

        # ════════════════════════════════════════════════════════════════════
        # ROW 22 – SIGNATURE  (full width bottom row)
        # ════════════════════════════════════════════════════════════════════
        hline(L, R, r22t)   # top of signature row spans full width

        sig_ty = r22t - R_SIG * 0.52
        c.setFont(*FB)
        sig_lbl = "Signature du Donneur d'ordre"
        c.drawString(L + 2*mm, sig_ty, sig_lbl)
        sw = pdfmetrics.stringWidth(sig_lbl, *FB)
        hline(L + 2*mm + sw + 2, L + 85*mm, sig_ty - 1.2)

        # ════════════════════════════════════════════════════════════════════
        # LEGAL TEXT BOX – right column, rows 19-22 (beside debit + signature)
        # ════════════════════════════════════════════════════════════════════
        # Box border (top = r19t, bottom = B, left = split_x, right = R)
        c.rect(split_x, legal_b, R - split_x, legal_t - legal_b)

        legal = (
            "Veuillez exécuter les instructions ci-dessus à mes / nos risque(s). "
            "Nous nous engageons à indemniser la banque et ses agents pour toutes "
            "les conséquences résultant des irrégularités; retards; erreurs; omissions, "
            "ou mauvaise interprétation éventuelles, y compris les coût subis suite à "
            "l'identification incorrecte du / des bénéficiaire(s) par nos agents "
            "ou si, le cas échéant, la Banque décide de surseoir à l'exécution de nos "
            "instructions en attendant la confirmation formelle de l'identité du / "
            "des bénéficiaire(s)."
        )
        c.setFont(*FSM)
        txt = c.beginText(split_x + 2*mm, legal_t - 3*mm)
        txt.setLeading(8.5)
        max_lw = (R - split_x) - 4*mm
        buf = []
        for word in legal.split():
            test = ' '.join(buf + [word])
            if pdfmetrics.stringWidth(test, FSM[0], FSM[1]) > max_lw:
                txt.textLine(' '.join(buf))
                buf = [word]
            else:
                buf.append(word)
        if buf:
            txt.textLine(' '.join(buf))
        c.drawText(txt)

        c.showPage()
        c.save()
        buffer.seek(0)
        return buffer.getvalue()


__all__ = ["DTBSlip"]