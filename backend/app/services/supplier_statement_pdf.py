
# --- Modular Section Drawing Functions ---
from io import BytesIO
from datetime import datetime
from reportlab.lib.pagesizes import A4
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, Image, PageBreak, Flowable
)
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas

def draw_header(canvas, doc, company_name, company_address, title, logo_path=None):
    canvas.saveState()
    width, height = A4
    margin = 30
    y = height - margin
    # Logo placeholder (left)
    if logo_path:
        try:
            canvas.drawImage(logo_path, margin, y-40, width=60, height=40, preserveAspectRatio=True)
        except Exception:
            pass
    # Company name and address
    canvas.setFont('Helvetica-Bold', 14)
    canvas.drawString(margin + 70, y-10, company_name)
    canvas.setFont('Helvetica', 10)
    canvas.drawString(margin + 70, y-25, company_address)
    # Title
    canvas.setFont('Helvetica-Bold', 16)
    canvas.drawCentredString(width/2, y-60, title)
    # Timestamp
    canvas.setFont('Helvetica', 8)
    canvas.drawRightString(width - margin, y-10, f"Generated: {datetime.now().strftime('%Y-%m-%d %H:%M')}")
    canvas.restoreState()

def draw_supplier_info(story, supplier, period):
    styles = getSampleStyleSheet()
    box_style = ParagraphStyle('box', parent=styles['Normal'], fontSize=10, spaceAfter=2, wordWrap='CJK', fontName='Helvetica')
    label_col_width = 120
    value_col_width = 340
    data = [
        [Paragraph('<b>Supplier Name:</b>', box_style), Paragraph(supplier.get('name', ''), box_style)],
        [Paragraph('<b>Address:</b>', box_style), Paragraph(supplier.get('address', ''), box_style)],
        [Paragraph('<b>Contact:</b>', box_style), Paragraph(supplier.get('contact', ''), box_style)],
        [Paragraph('<b>Currency:</b>', box_style), Paragraph(supplier.get('currency', ''), box_style)],
        [Paragraph('<b>Statement Period:</b>', box_style), Paragraph(period, box_style)],
    ]
    t = Table(data, hAlign='LEFT', colWidths=[label_col_width, value_col_width])
    t.setStyle(TableStyle([
        ('BOX', (0,0), (-1,-1), 0.5, colors.HexColor('#B0B0B0')),
        ('INNERGRID', (0,0), (-1,-1), 0.25, colors.HexColor('#D0D0D0')),
        ('BACKGROUND', (0,0), (0,-1), colors.whitesmoke),
        ('VALIGN', (0,0), (-1,-1), 'TOP'),
        ('LEFTPADDING', (0,0), (-1,-1), 12),
        ('RIGHTPADDING', (0,0), (-1,-1), 12),
        ('TOPPADDING', (0,0), (-1,-1), 8),
        ('BOTTOMPADDING', (0,0), (-1,-1), 8),
    ]))
    story.append(Spacer(1, 18))
    story.append(t)
    story.append(Spacer(1, 22))

def draw_summary_boxes(story, summary):
    styles = getSampleStyleSheet()
    box_style = ParagraphStyle('summary', parent=styles['Normal'], fontSize=11, alignment=1, spaceAfter=2, fontName='Helvetica-Bold')
    col_widths = [110, 110, 110, 110, 110]
    data = [[
        Paragraph(f"<b>Total Invoiced</b><br/><font color='#222'>{summary['total_invoiced']}</font>", box_style),
        Paragraph(f"<b>Total Paid</b><br/><font color='#222'>{summary['total_paid']}</font>", box_style),
        Paragraph(f"<b>Outstanding</b><br/><font color='#222'>{summary['outstanding']}</font>", box_style),
        Paragraph(f"<b>In Process</b><br/><font color='#222'>{summary['in_process']}</font>", box_style),
        Paragraph(f"<b>Remaining Balance</b><br/><font color='#222'>{summary['remaining_balance']}</font>", box_style),
    ]]
    t = Table(data, colWidths=col_widths, hAlign='LEFT')
    t.setStyle(TableStyle([
        ('BOX', (0,0), (-1,-1), 0.5, colors.HexColor('#B0B0B0')),
        ('INNERGRID', (0,0), (-1,-1), 0.25, colors.HexColor('#D0D0D0')),
        ('BACKGROUND', (0,0), (-1,-1), colors.HexColor('#f8fafd')),
        ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
        ('LEFTPADDING', (0,0), (-1,-1), 14),
        ('RIGHTPADDING', (0,0), (-1,-1), 14),
        ('TOPPADDING', (0,0), (-1,-1), 10),
        ('BOTTOMPADDING', (0,0), (-1,-1), 10),
    ]))
    story.append(t)
    story.append(Spacer(1, 22))

def draw_invoice_table(story, invoices):
    styles = getSampleStyleSheet()
    header_style = ParagraphStyle('header', parent=styles['Normal'], fontSize=10, alignment=1, textColor=colors.HexColor('#222'), fontName='Helvetica-Bold', spaceAfter=2)
    cell_style = ParagraphStyle('cell', parent=styles['Normal'], fontSize=9, wordWrap='CJK', fontName='Helvetica', spaceAfter=1)
    # Dynamic column widths based on max content length, but with min/max for balance
    col_widths = [90, 80, 80, 70, 70, 120, 70]
    data = [[
        Paragraph('<b>Invoice Number</b>', header_style),
        Paragraph('<b>Invoice Date</b>', header_style),
        Paragraph('<b>Due Date</b>', header_style),
        Paragraph('<b>Amount</b>', header_style),
        Paragraph('<b>Paid</b>', header_style),
        Paragraph('<b>Status</b>', header_style),
        Paragraph('<b>Balance</b>', header_style),
    ]]
    for inv in invoices:
        data.append([
            Paragraph(str(inv.get('invoice_number', '')), cell_style),
            Paragraph(str(inv.get('invoice_date', '')), cell_style),
            Paragraph(str(inv.get('due_date', '')), cell_style),
            Paragraph(str(inv.get('amount', '')), cell_style),
            Paragraph(str(inv.get('paid', '')), cell_style),
            Paragraph(str(inv.get('status', '')), cell_style),
            Paragraph(str(inv.get('balance', '')), cell_style),
        ])
    t = Table(data, colWidths=col_widths, repeatRows=1)
    t.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), colors.HexColor('#f3f4f6')),
        ('TEXTCOLOR', (0,0), (-1,0), colors.HexColor('#222')),
        ('ALIGN', (0,0), (-1,0), 'CENTER'),
        ('FONTNAME', (0,0), (-1,0), 'Helvetica-Bold'),
        ('FONTSIZE', (0,0), (-1,0), 10),
        ('GRID', (0,0), (-1,-1), 0.25, colors.HexColor('#B0B0B0')),
        ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
        ('ROWBACKGROUNDS', (0,1), (-1,-1), [colors.white, colors.HexColor('#f8fafd')]),
        ('LEFTPADDING', (0,0), (-1,-1), 10),
        ('RIGHTPADDING', (0,0), (-1,-1), 10),
        ('TOPPADDING', (0,0), (-1,-1), 7),
        ('BOTTOMPADDING', (0,0), (-1,-1), 7),
    ]))
    story.append(Paragraph('<b>Invoice Details</b>', styles['Heading4']))
    story.append(t)
    story.append(Spacer(1, 22))

def draw_aging(story, aging):
    styles = getSampleStyleSheet()
    cell_style = ParagraphStyle('cell', parent=styles['Normal'], fontSize=9, alignment=1, fontName='Helvetica')
    data = [[
        Paragraph('<b>0-30 days</b>', cell_style),
        Paragraph('<b>31-60 days</b>', cell_style),
        Paragraph('<b>61-90 days</b>', cell_style),
        Paragraph('<b>90+ days</b>', cell_style),
    ], [
        Paragraph(str(aging.get('0-30', '')), cell_style),
        Paragraph(str(aging.get('31-60', '')), cell_style),
        Paragraph(str(aging.get('61-90', '')), cell_style),
        Paragraph(str(aging.get('90+', '')), cell_style),
    ]]
    t = Table(data, colWidths=[110, 110, 110, 110], hAlign='LEFT')
    t.setStyle(TableStyle([
        ('BOX', (0,0), (-1,-1), 0.5, colors.HexColor('#B0B0B0')),
        ('BACKGROUND', (0,0), (-1,0), colors.HexColor('#f3f4f6')),
        ('ALIGN', (0,0), (-1,-1), 'CENTER'),
        ('GRID', (0,0), (-1,-1), 0.25, colors.HexColor('#D0D0D0')),
        ('LEFTPADDING', (0,0), (-1,-1), 10),
        ('RIGHTPADDING', (0,0), (-1,-1), 10),
        ('TOPPADDING', (0,0), (-1,-1), 7),
        ('BOTTOMPADDING', (0,0), (-1,-1), 7),
    ]))
    story.append(Paragraph('<b>Aging Analysis</b>', styles['Heading4']))
    story.append(t)
    story.append(Spacer(1, 18))

def draw_footer(canvas, doc):
    canvas.saveState()
    width, height = A4
    margin = 30
    canvas.setFont('Helvetica', 8)
    canvas.drawString(margin, 20, 'System Generated Statement. No signature required.')
    canvas.drawString(width/2, 20, '_________________________')
    canvas.drawString(width/2, 10, 'Signature')
    canvas.drawRightString(width - margin, 20, f"Page {doc.page}")
    canvas.restoreState()

# --- Main PDF Generation Function ---
def generate_supplier_statement_pdf(company, supplier, summary, invoices, aging, period, logo_path=None):
    buffer = BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=A4, leftMargin=30, rightMargin=30, topMargin=90, bottomMargin=40)
    story = []
    # Supplier Info
    draw_supplier_info(story, supplier, period)
    # Financial Summary
    draw_summary_boxes(story, summary)
    # Invoice Table
    draw_invoice_table(story, invoices)
    # Aging Analysis
    draw_aging(story, aging)
    def on_first_page(canvas, doc):
        draw_header(canvas, doc, company['name'], company['address'], 'Supplier Statement', logo_path)
        draw_footer(canvas, doc)
    def on_later_pages(canvas, doc):
        draw_header(canvas, doc, company['name'], company['address'], 'Supplier Statement', logo_path)
        draw_footer(canvas, doc)
    doc.build(story, onFirstPage=on_first_page, onLaterPages=on_later_pages)
    buffer.seek(0)
    return buffer
