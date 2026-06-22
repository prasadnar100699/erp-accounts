from io import BytesIO
from fastapi import Response
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import A4
from .bancobu_slip import BancobuSlip


def generate_bancobu_pdf():

    buffer = BytesIO()
    c = canvas.Canvas(buffer, pagesize=A4)

    BancobuSlip().draw_template(c)

    c.save()
    buffer.seek(0)

    return Response(buffer.read(), media_type="application/pdf")
