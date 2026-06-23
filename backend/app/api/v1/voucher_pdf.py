# backend/app/api/v1/voucher_pdf.py
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from fastapi.responses import StreamingResponse, JSONResponse
from app.api.deps import get_db
from app.models.accounting import JournalEntry, JournalLine, ChartOfAccount
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from io import BytesIO

router = APIRouter(prefix="/accounting", tags=["Accounting"])


@router.get("/vouchers/{voucher_number}/pdf")
def voucher_pdf(voucher_number: str, db: Session = Depends(get_db)):
    """
    Generate PDF for a voucher.
    Supports:
    - Modern format: CV/2026/0003, RV/2026/0001 (voucher_number match)
    - Legacy format: JRN-000001, JRN-000013 (fallback to id lookup)
    """
    journal = None

    # Strategy 1: Direct match on voucher_number (modern/manual vouchers)
    journal = db.query(JournalEntry).filter(
        JournalEntry.voucher_number == voucher_number
    ).first()

    # Strategy 2: Legacy JRN-XXXX → extract number → lookup by ID
    if not journal and voucher_number.upper().startswith("JRN-"):
        try:
            id_part = voucher_number[4:].strip().lstrip("0")
            if id_part.isdigit():
                journal_id = int(id_part)
                journal = db.query(JournalEntry).filter(
                    JournalEntry.id == journal_id
                ).first()
        except (ValueError, IndexError):
            pass

    # Strategy 3: Pure number input (someone types just "1" or "000013")
    if not journal:
        try:
            possible_id = int(voucher_number.lstrip("0"))
            if 1 <= possible_id <= 9999999:
                journal = db.query(JournalEntry).filter(
                    JournalEntry.id == possible_id
                ).first()
        except ValueError:
            pass

    if not journal:
        raise HTTPException(
            status_code=404,
            detail=f"Voucher '{voucher_number}' not found. "
                   f"No matching voucher_number or numeric ID."
        )

    # Fetch lines
    lines = (
        db.query(JournalLine, ChartOfAccount)
        .join(ChartOfAccount, JournalLine.account_id == ChartOfAccount.id)
        .filter(JournalLine.journal_id == journal.id)
        .order_by(JournalLine.id.asc())
        .all()
    )

    # ── PDF Generation ────────────────────────────────────────────────────────
    buffer = BytesIO()
    p = canvas.Canvas(buffer, pagesize=A4)
    width, height = A4
    y = height - 60

    # Title
    p.setFont("Helvetica-Bold", 16)
    title = getattr(journal, 'voucher_type', journal.reference_type or 'Journal') + " Voucher"
    p.drawString(50, y, title)
    y -= 28

    # Voucher info
    p.setFont("Helvetica", 11)
    p.drawString(50, y, f"Voucher No: {journal.voucher_number or f'JRN-{journal.id:06d}'}")
    y -= 18
    p.drawString(50, y, f"Date: {journal.date.strftime('%d %b %Y') if journal.date else 'N/A'}")
    y -= 18
    p.drawString(50, y, f"Status: {'POSTED' if journal.is_posted else 'DRAFT'}")
    y -= 32

    # Narration
    if journal.description:
        p.setFont("Helvetica-Bold", 11)
        p.drawString(50, y, "Narration:")
        y -= 18
        p.setFont("Helvetica", 10)

        # Better word wrapping
        words = journal.description.split()
        line = ""
        for word in words:
            test = (line + " " + word).strip() if line else word
            if p.stringWidth(test) > width - 120:
                p.drawString(60, y, line)
                y -= 14
                line = word
            else:
                line = test
        if line:
            p.drawString(60, y, line)
        y -= 28

    # Table header
    p.setFont("Helvetica-Bold", 10)
    p.drawString(50, y, "Dr/Cr")
    p.drawString(100, y, "Particulars / Account")
    p.drawString(320, y, "Debit (₹)")
    p.drawString(440, y, "Credit (₹)")
    y -= 14
    p.line(45, y, width - 45, y)
    y -= 10

    # Table rows
    p.setFont("Helvetica", 9)
    for line_obj, acc in lines:
        if y < 70:
            p.showPage()
            y = height - 60

        drcr = "Dr" if float(line_obj.debit or 0) > 0 else "Cr"
        debit_str = f"{float(line_obj.debit or 0):,.2f}" if line_obj.debit else "—"
        credit_str = f"{float(line_obj.credit or 0):,.2f}" if line_obj.credit else "—"

        p.drawString(50, y, drcr)
        p.drawString(100, y, f"{acc.name} ({acc.code})")
        p.drawString(320, y, debit_str)
        p.drawString(440, y, credit_str)
        y -= 16

    # Totals
    total_debit = sum(float(l.debit or 0) for l, _ in lines)
    total_credit = sum(float(l.credit or 0) for l, _ in lines)
    y -= 8
    p.setFont("Helvetica-Bold", 10)
    p.drawString(320, y, f"Total Debit: {total_debit:,.2f}")
    p.drawString(440, y, f"Total Credit: {total_credit:,.2f}")

    p.showPage()
    p.save()
    buffer.seek(0)

    # Filename
    safe_name = (
        journal.voucher_number or f"JRN-{journal.id:06d}"
    ).replace("/", "-").replace(" ", "_") + ".pdf"

    return StreamingResponse(
        buffer,
        media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename=\"{safe_name}\""}
    )


@router.get("/debug-voucher/{ref}")
def debug_voucher_lookup(ref: str, db: Session = Depends(get_db)):
    """
    Debug endpoint: shows how voucher lookup would work for a given reference
    Useful to diagnose why JRN-XXXX is returning 404
    """
    journal = None
    lookup_steps = []

    # Step 1: Try as voucher_number
    journal = db.query(JournalEntry).filter(
        JournalEntry.voucher_number == ref
    ).first()
    lookup_steps.append({
        "method": "voucher_number exact match",
        "value": ref,
        "found": journal is not None
    })

    # Step 2: Try JRN- prefix → ID
    if not journal and ref.upper().startswith("JRN-"):
        try:
            id_part = ref[4:].strip().lstrip("0")
            if id_part.isdigit():
                jid = int(id_part)
                journal = db.query(JournalEntry).filter(
                    JournalEntry.id == jid
                ).first()
                lookup_steps.append({
                    "method": "JRN- prefix → id",
                    "extracted_id": jid,
                    "found": journal is not None
                })
        except Exception as e:
            lookup_steps.append({
                "method": "JRN- prefix parse",
                "error": str(e)
            })

    # Step 3: Try pure numeric
    if not journal:
        try:
            possible_id = int(ref.lstrip("0"))
            if 1 <= possible_id <= 9999999:
                journal = db.query(JournalEntry).filter(
                    JournalEntry.id == possible_id
                ).first()
                lookup_steps.append({
                    "method": "pure numeric → id",
                    "extracted_id": possible_id,
                    "found": journal is not None
                })
        except ValueError:
            lookup_steps.append({"method": "pure numeric parse", "status": "not numeric"})

    if journal:
        return JSONResponse({
            "found": True,
            "journal_id": journal.id,
            "voucher_number": journal.voucher_number,
            "reference_number": journal.reference_number,
            "reference_type": journal.reference_type,
            "description": journal.description[:80] + "..." if journal.description else None,
            "lookup_steps": lookup_steps
        })
    else:
        return JSONResponse({
            "found": False,
            "ref": ref,
            "lookup_steps": lookup_steps
        })