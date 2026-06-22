# backend/app/services/receipt_pdf_generator.py
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.platypus import (
    SimpleDocTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
    HRFlowable,
    KeepTogether,
)
from reportlab.pdfgen import canvas
from reportlab.lib.enums import TA_CENTER, TA_RIGHT, TA_LEFT
from io import BytesIO
from decimal import Decimal
from datetime import date
from typing import List, Dict, Optional, Union


def number_to_words_inr(amount: Union[Decimal, float, int]) -> str:
    try:
        n = int(amount)
    except Exception:
        return "Zero"
    if n == 0:
        return "Zero"

    units = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"]
    teens = ["Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
             "Seventeen", "Eighteen", "Nineteen"]
    tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"]

    def helper(n):
        if n < 10: return units[n]
        if n < 20: return teens[n-10]
        if n < 100: return tens[n//10] + (" " + units[n%10] if n%10 else "")
        if n < 1000: return units[n//100] + " Hundred" + (" " + helper(n%100) if n%100 else "")
        if n < 1000000: return helper(n//1000) + " Thousand" + (" " + helper(n%1000) if n%1000 else "")
        if n < 1000000000: return helper(n//1000000) + " Million" + (" " + helper(n%1000000) if n%1000000 else "")
        return str(n)

    return helper(n) or "Zero"


class WatermarkCanvas(canvas.Canvas):
    def __init__(self, *args, watermark_text: Optional[str] = None, **kwargs):
        super().__init__(*args, **kwargs)
        self.watermark_text = watermark_text

    def draw_watermark(self):
        if not self.watermark_text:
            return
        self.saveState()
        self.setFont("Helvetica-Bold", 68)
        self.setFillColorRGB(0.94, 0.94, 0.98)
        self.rotate(44)
        self.setFillAlpha(0.11)
        w, h = A4
        self.drawCentredString(w/2, h/2 - 80, self.watermark_text.upper())
        self.restoreState()


class ProfessionalReceiptGenerator:
    @staticmethod
    def generate(
        receipt_no: str,
        receipt_date: date,
        customer_name: str,
        amount: Union[Decimal, float, int],
        currency: str = "INR",
        payment_mode: str = "CASH",
        bank_reference: Optional[str] = None,
        bank_name: Optional[str] = None,
        account_particulars: str = "On Account",
        company_name: str = "ALCHEM INDUSTRIES SURL",
        company_address: str = "13 AV. DE LA VICTOIRE, BGF CARE",
        email: str = "info@alchemburundi.com",
        phone: str = "+257 XX XX XX XX",
        website: str = "www.alchemburundi.com",
        account_nif: str = "NIF 4000000291",
        account_ref: str = "(5)",
        through_line: str = "BGF BIF A/C - 74192",
        on_account_of: str = "BGF 2501023",
        amount_words: Optional[str] = None,
        status: str = "CREATED",
        allocations: Optional[List[Dict]] = None,
        payment_details: Optional[Dict] = None,
        show_accounting_entry: bool = False,
    ) -> bytes:
        buf = BytesIO()

        watermark = None
        st = status.upper()
        if st == "CREATED":
            watermark = "PENDING APPROVAL"
        elif st in ("REVERSED", "CANCELLED"):
            watermark = "REVERSED"

        doc = SimpleDocTemplate(
            buf,
            pagesize=A4,
            leftMargin=20*mm,
            rightMargin=20*mm,
            topMargin=16*mm,
            bottomMargin=20*mm
        )

        styles = getSampleStyleSheet()
        styles.add(ParagraphStyle('HdrBold',    fontName='Helvetica-Bold', fontSize=15, alignment=TA_CENTER))
        styles.add(ParagraphStyle('TitleBold',  fontName='Helvetica-Bold', fontSize=13, alignment=TA_CENTER))
        styles.add(ParagraphStyle('RightBold',  fontName='Helvetica-Bold', fontSize=11, alignment=TA_RIGHT))
        styles.add(ParagraphStyle('Label',      fontName='Helvetica-Bold', fontSize=10))
        styles.add(ParagraphStyle('SmallGray',  fontName='Helvetica',      fontSize=9,  textColor=colors.gray))

        elements = []

        # Header ─ very compact
        elements += [
            Paragraph(company_name, styles['HdrBold']),
            Spacer(1, 1.5*mm),
            Paragraph(f"{company_address} • {account_nif}", styles['BodyText']),
            Paragraph(f"E-mail: {email} • Phone: {phone}", styles['BodyText']),
            Paragraph(f"Website: {website}", styles['BodyText']) if website else Spacer(1,0),
            Spacer(1, 5*mm),
            HRFlowable(width="100%", thickness=1.2, color=colors.black),
            Spacer(1, 6*mm),
        ]

        # Title line + status + date ─ compact
        top_row = [
            # Paragraph("RECEIPT VOUCHER", styles['TitleBold']),
            # Paragraph(f"Status: {st}", styles['RightBold']),
        ]
        date_row = [
            Paragraph(f"No.: {receipt_no}", styles['BodyText']),
            Paragraph(f"Dated: {receipt_date.strftime('%d-%b-%Y')}", styles['RightBold']),
        ]

        header_tbl = Table([top_row, date_row], colWidths=[doc.width*0.58, doc.width*0.42])
        header_tbl.setStyle(TableStyle([
            ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
            ('ALIGN',   (1,0), (1,-1), 'RIGHT'),
            ('LEFTPADDING',  (0,0), (0,-1), 0),
            ('RIGHTPADDING', (1,0), (1,-1), 0),
        ]))
        elements += [header_tbl, Spacer(1, 8*mm)]

        # Customer ─ compact
        cust_lines = [f"<b>{customer_name}</b>"]
        if account_nif or account_ref:
            cust_lines.append(f"NIF {account_nif} {account_ref}".strip())

        elements += [
            Paragraph("Received From:", styles['Label']),
            Spacer(1, 1*mm),
            Paragraph("<br/>".join(cust_lines), styles['BodyText']),
            Spacer(1, 7*mm),
        ]

        # Payment details ─ tighter table
        payment_rows = [["Payment Mode", payment_mode.upper()]]

        if payment_details:
            for k, v in payment_details.items():
                if v:
                    nice_k = k.replace("_", " ").title()
                    payment_rows.append([nice_k, str(v)])
        else:
            if bank_name:
                payment_rows.append(["Bank", bank_name])
            if bank_reference:
                label = "Ref / Cheque No" if "CHEQUE" in payment_mode.upper() else "Reference"
                payment_rows.append([label, bank_reference])
            payment_rows.append(["Account", through_line])

        pay_table = Table(payment_rows, colWidths=[42*mm, doc.width - 42*mm])
        pay_table.setStyle(TableStyle([
            ('FONTNAME', (0,0), (0,-1), 'Helvetica-Bold'),
            ('FONTSIZE', (0,0), (0,-1), 10),
            ('ALIGN', (0,0), (0,-1), 'LEFT'),
            ('ALIGN', (1,0), (1,-1), 'LEFT'),
            ('GRID',  (0,0), (-1,-1), 0.5, colors.lightgrey),
            ('BACKGROUND', (0,0), (0,-1), colors.HexColor('#f8f9fa')),
            ('BOX',   (0,0), (-1,-1), 0.7, colors.grey),
            ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
            ('PADDING', (0,0), (-1,-1), 5),
        ]))

        elements += [
            Paragraph("Payment Details", styles['Label']),
            Spacer(1, 1.5*mm),
            KeepTogether(pay_table),
            Spacer(1, 8*mm),
        ]

        # Allocation ─ very compact when on account
        elements.append(Paragraph("Allocation", styles['Label']))
        elements.append(Spacer(1, 1.5*mm))

        if allocations and len(allocations) > 0:
            # ... keep your existing allocation table logic ...
            # (omitted here for brevity – keep as is, but reduce spacers to 3–4 mm)
            elements.append(Spacer(1, 4*mm))
        else:
            elements.append(Paragraph(
                f"<b>On Account / Advance</b><br/>{account_particulars}",
                styles['BodyText']
            ))
            elements.append(Spacer(1, 5*mm))

        # Amount ─ make it prominent
        words = amount_words or number_to_words_inr(amount)
        amount_str = f"{currency} {Decimal(amount):,.2f}"

        amount_block = Table(
            [
                ["Total Received", amount_str],
                ["In Words", f"{currency} {words.title()} Only"],
            ],
            colWidths=[95*mm, doc.width - 95*mm]
        )
        amount_block.setStyle(TableStyle([
            ('ALIGN',       (0,0), (0,-1), 'LEFT'),
            ('ALIGN',       (1,0), (1,-1), 'RIGHT'),
            ('FONTNAME',    (0,0), (0,-1), 'Helvetica-Bold'),
            ('FONTNAME',    (1,0), (1,-1), 'Helvetica-Bold'),
            ('FONTSIZE',    (0,0), (-1,-1), 13),
            ('TEXTCOLOR',   (1,0), (1,-1), colors.darkblue),
            ('GRID',        (0,0), (-1,-1), 1, colors.navy),
            ('BACKGROUND',  (1,0), (1,0), colors.HexColor('#f0f4ff')),
            ('BACKGROUND',  (1,1), (1,1), colors.HexColor('#f8f9fa')),
            ('VALIGN',      (0,0), (-1,-1), 'MIDDLE'),
            ('PADDING',     (0,0), (-1,-1), 8),
        ]))

        elements += [amount_block, Spacer(1, 10*mm)]

        # Signature + generated + disclaimer ─ compact bottom
        bottom = Table(
            [
                ["", Paragraph("Authorised Signatory", styles['RightBold'])],
                [Paragraph(f"Generated On: {date.today():%d-%b-%Y}", styles['SmallGray']), ""],
            ],
            colWidths=[doc.width/2, doc.width/2]
        )
        bottom.setStyle(TableStyle([
            ('ALIGN',       (1,0), (1,-1), 'RIGHT'),
            ('LINEABOVE',   (1,0), (1,0), 1, colors.black),
            ('TOPPADDING',  (1,0), (1,0), 14),
            ('FONTSIZE',    (0,1), (-1,1), 9),
            ('TEXTCOLOR',   (0,1), (-1,1), colors.gray),
        ]))

        # elements += [
        #     bottom,
        #     Spacer(1, 8*mm),
        #     Paragraph(
        #         "<i>This is a computer generated receipt – no signature required.</i>",
        #         styles['SmallGray']
        #     ),
        # ]

        def on_page(c, doc):
            c.__class__ = WatermarkCanvas
            c.watermark_text = watermark
            c.draw_watermark()

        doc.build(elements, onFirstPage=on_page, onLaterPages=on_page)

        buf.seek(0)
        return buf.read()