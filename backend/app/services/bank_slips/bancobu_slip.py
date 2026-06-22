from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib import colors
from io import BytesIO


class BancobuSlip:

    GREEN = colors.HexColor("#1b8f3c")

    # ==========================================================
    # PUBLIC ENTRY (backend uses this)
    # ==========================================================
    def generate_pdf(self, data=None):
        buf = BytesIO()
        c = canvas.Canvas(buf, pagesize=A4)
        self.draw(c)
        c.save()
        buf.seek(0)
        return buf.read()

    # ==========================================================
    # HELPERS
    # ==========================================================

    def line(self, c, x1, y1, x2, y2, dash=None, w=1):
        c.setStrokeColor(self.GREEN)
        c.setLineWidth(w)
        if dash:
            c.setDash(dash)
        else:
            c.setDash([])
        c.line(x1, y1, x2, y2)

    def rect(self, c, x, y, w, h):
        c.setStrokeColor(self.GREEN)
        c.rect(x, y, w, h, fill=0)

    def label(self, c, txt, x, y, size=7):
        c.setFont("Helvetica-Bold", size)
        c.setFillColor(self.GREEN)
        c.drawString(x, y, txt)

    # ==========================================================
    # MAIN DRAW
    # ==========================================================

    def draw(self, c):

        W, H = A4

        # --- calibrated margins from scan ---
        LM = 17 * mm
        RM = 17 * mm
        TOP = H - 16 * mm
        BOTTOM = 20 * mm

        body_w = W - LM - RM

        # ======================================================
        # HEADER
        # ======================================================

        # Logo placeholder
        self.rect(c, LM, TOP - 20, 38, 16)

        # Title
        c.setFont("Helvetica-Bold", 18)
        c.drawCentredString(W / 2, TOP - 4, "ORDRE DE PAIEMENT")

        # Number box
        nbx = W - RM - 70
        self.rect(c, nbx, TOP - 18, 70, 18)
        self.label(c, "N°", nbx + 4, TOP - 6)
        c.setFont("Helvetica", 8)
        c.drawString(nbx + 18, TOP - 13, "Payment Orders Form")

        # A/to line
        c.setFont("Helvetica", 8)
        c.drawString(W/2 - 120, TOP - 25, "A / to")
        self.line(c, W/2 - 80, TOP - 27, W - 110, TOP - 27)

        # Subtitle
        c.drawCentredString(
            W/2,
            TOP - 35,
            "Veuillez effectuer cet Ordre de Paiement / Please make this Payment Order"
        )

        # ======================================================
        # BODY FRAME
        # ======================================================

        body_top = TOP - 45

        self.rect(c, LM, BOTTOM, body_w, body_top - BOTTOM)

        # Column split EXACT ratio from scan
        split = LM + body_w * 0.382
        self.line(c, split, BOTTOM, split, body_top)

        # ======================================================
        # LEFT COLUMN
        # ======================================================

        lx = LM + 5
        lw = split - LM - 10
        y = body_top - 10

        left_blocks = [
            ("Monnaie / Currency", 12),
            ("Montant en chiffres / Amount in figures", 12),
            ("Montant en lettres / Amount in words", 20),
            ("Les frais de transfert sont à charge du / Transfer charges payable by", 16)
        ]

        for txt, h in left_blocks:
            self.label(c, txt, lx, y)
            y -= 4
            self.line(c, lx, y, lx + lw, y)
            y -= h

        # checkboxes calibrated
        c.setFont("Helvetica", 8)
        c.drawString(lx + 3, y + 5, "□ Bénéficiaire")
        c.drawString(lx + 95, y + 5, "□ Donneur d'ordre")

        y -= 16

        # dashed write zone
        for _ in range(3):
            self.line(c, lx, y, lx + lw, y, dash=[3, 3])
            y -= 8

        # notice header
        self.label(c, "Avis important / Important Notice", lx, y)
        y -= 6
        self.line(c, lx, y, lx + lw, y)
        y -= 32

        # bank auth
        self.label(c, "Autorisation de la Banque / Bank authorisation", lx, y)
        y -= 4
        self.line(c, lx, y, lx + lw, y)

        # ======================================================
        # RIGHT COLUMN
        # ======================================================

        rx = split + 6
        rw = W - RM - rx
        ry = body_top - 8

        fields = [
            ("Nom du Donneur d'ordre / Ordering Customer Name", True),
            ("Adresse / Address", True),
            ("Tel.", True),
            ("Numéro de compte / Account Number", False),
            ("Nom du Bénéficiaire / Beneficiary Name", True),
            ("Adresse / Address", True),
            ("Banque du Bénéficiaire / Beneficiary Bank", True),
            ("Numéro de compte / Account Number", False),
            ("Code IBAN / IBAN Code", False),
            ("Code Swift / Swift Code", False),
            ("Communication à transmettre au Bénéficiaire", True),
            ("Numéro de licence et documents joints", True),
            ("Date et Signature(s)", True),
        ]

        for txt, dashed in fields:
            self.label(c, txt, rx, ry)
            ry -= 5

            self.line(
                c,
                rx,
                ry,
                rx + rw,
                ry,
                dash=[3, 3] if dashed else None
            )

            ry -= 14
