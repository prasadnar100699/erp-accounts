# backend/app/services/agent_payment_service.py

import os
from datetime import datetime
from decimal import Decimal
from sqlalchemy.orm import Session
from sqlalchemy import text
from fastapi.responses import FileResponse
from fastapi import HTTPException
from app.core.config import settings
from app.models.ap.agent_payment import AgentPayment
from app.models.payment_waiting_list import PaymentWaitingList
from app.services.accounting.event_posting_service import EventPostingService
from app.db.session import get_db
# ✅ CORRECT IMPORT - Use your actual file
from app.services.bank_slip_pdf import BankSlipPDFGenerator
from fastapi import UploadFile


class AgentPaymentService:

    @staticmethod
    def get_accounting_preview(db: Session):
        rows = db.execute(
            text("""
                SELECT
                    aml.sequence,
                    aml.entry_type,
                    aml.account_id,
                    aml.is_dynamic,
                    aml.dynamic_source,
                    aml.description,
                    coa.code,
                    coa.name
                FROM accounting_event_mapping_line aml
                INNER JOIN accounting_event ae ON ae.id = aml.event_id
                LEFT JOIN chart_of_accounts coa ON coa.id = aml.account_id
                WHERE ae.event_code = 'AP_AGENT_EXPENSE_PAYMENT'
                AND aml.is_active = 1
                ORDER BY aml.sequence
            """)
        ).fetchall()

        lines = [
            {
                "sequence": row.sequence,
                "entry_type": row.entry_type,
                "account_id": row.account_id,
                "account_code": row.code,
                "account_name": row.name,
                "is_dynamic": bool(row.is_dynamic),
                "dynamic_source": row.dynamic_source,
                "description": row.description,
            }
            for row in rows
        ]

        return {
            "event_code": "AP_AGENT_EXPENSE_PAYMENT",
            "lines": lines
        }

    @staticmethod
    def create_payment(
        db: Session,
        purchase_db: Session,
        payment_waiting_id: int,
        payment_mode: str,
        ledger_account_id: int,
        reference_no: str,
        narration: str,
        fiscal_period_id: int,
        created_by: int
    ):

        invoice = purchase_db.query(PaymentWaitingList).filter(
            PaymentWaitingList.payment_waiting_id == payment_waiting_id,
            PaymentWaitingList.against_type == "AGENT_INVOICE"
        ).first()

        if not invoice:
            raise ValueError(f"Agent Invoice {payment_waiting_id} not found")

        # Check for existing payment
        existing = db.query(AgentPayment).filter(
            AgentPayment.payment_waiting_id == payment_waiting_id
        ).first()

        if existing:
            return {
                "success": False,
                "message": "Payment voucher already exists for this invoice",
                "payment_id": existing.id,
                "voucher_number": existing.voucher_number,
                "already_exists": True
            }

        amount = Decimal(str(invoice.total_amount or invoice.amount_need_to_pay or 0))

        # Get Currency Code
        currency_row = purchase_db.execute(
            text(f"""
                SELECT COALESCE(cm.currency_code, 'USD') AS currency_code
                FROM {settings.INVENTORY_DB_NAME}.supporting_accounts sa
                LEFT JOIN {settings.USER_DB_NAME}.currency_master cm
                    ON cm.currency_key = sa.currency_key
                WHERE sa.supporting_accounts_key = :agent_key
                LIMIT 1
            """),
            {"agent_key": invoice.forwarding_agent_key}
        ).fetchone()

        currency_code = currency_row.currency_code if currency_row else "USD"

        # Create Payment
        payment = AgentPayment(
            payment_waiting_id=payment_waiting_id,
            agent_key=invoice.forwarding_agent_key,
            company_key=invoice.company_key,
            invoice_number=invoice.invoice_number,
            invoice_date=invoice.invoice_date,
            amount=amount,
            payment_mode=payment_mode,
            ledger_account_id=ledger_account_id,
            reference_no=reference_no,
            narration=narration,
            fiscal_period_id=fiscal_period_id,
            currency_code=currency_code,
            exchange_rate=Decimal("1.000000"),
            payment_status="PAYMENT_CREATED",
            created_by=created_by,
            is_posted=False,
            bank_slip_path=None  # For local agents
        )

        db.add(payment)
        db.flush()

        # Accounting Posting
        context = {
            "reference_id": payment.id,
            "reference_no": invoice.invoice_number,
            "invoice_number": invoice.invoice_number,
            "date": invoice.invoice_date,
            "payment_date": invoice.invoice_date,
            "supplier_key": invoice.forwarding_agent_key,
            "supplier_id": invoice.forwarding_agent_key,
            "agent_key": invoice.forwarding_agent_key,
            "company_key": invoice.company_key,
            "amount": amount,
            "total_amount": amount,
            "net_amount": amount,
            "bank_ledger": ledger_account_id,
            "payment_mode": payment_mode,
            "fiscal_period_id": fiscal_period_id
        }

        posting_result = EventPostingService(db).create_and_post_event_journal(
            event_code="AP_AGENT_EXPENSE_PAYMENT",
            context=context,
            company_id=invoice.company_key,
            currency=currency_code,
            exchange_rate=Decimal("1"),
            performed_by_id=created_by,
            performed_by_name="agent_payment"
        )

        if posting_result.get("status") not in ("posted", "created_and_posted", "duplicate", "posted_existing"):
            raise ValueError(f"Posting failed: {posting_result}")

        payment.journal_entry_id = posting_result.get("journal_id")

        # Update statuses
        db.execute(
            text("""
                UPDATE ap_invoice_state
                SET status = 'PAYMENT_CREATED', outstanding_amount = 0, updated_at = NOW()
                WHERE source_invoice_id = :source_invoice_id
            """),
            {"source_invoice_id": payment_waiting_id}
        )

        purchase_db.execute(
            text("""
                UPDATE payment_waiting_list
                SET status = 'PAYMENT_CREATED', payment_status = 'PAYMENT_CREATED', updated_at = NOW()
                WHERE payment_waiting_id = :payment_waiting_id
            """),
            {"payment_waiting_id": payment_waiting_id}
        )

        purchase_db.commit()
        db.commit()
        db.refresh(payment)

        return {
            "success": True,
            "message": "Agent Payment posted successfully",
            "payment_id": payment.id,
            "journal_entry_id": payment.journal_entry_id,
            "voucher_number": posting_result.get("voucher_number"),
            "posting_result": posting_result
        }

    @staticmethod
    def get_payments(db: Session):
        return db.query(AgentPayment).order_by(AgentPayment.id.desc()).all()

    @staticmethod
    def get_payment(db: Session, payment_id: int):
        payment = db.query(AgentPayment).filter(AgentPayment.id == payment_id).first()
        if not payment:
            raise ValueError(f"Payment {payment_id} not found")
        return payment
    
    @staticmethod
    def generate_payment_voucher_pdf(db: Session, payment_id: int):
        # Find payment by id or payment_waiting_id
        payment = db.query(AgentPayment).filter(
            (AgentPayment.id == payment_id) |
            (AgentPayment.payment_waiting_id == payment_id)
        ).first()

        if not payment:
            raise ValueError(f"Payment with id or waiting_id {payment_id} not found")

        # Get Journal Lines
        journal_lines = []
        if payment.journal_entry_id:
            # Detect correct column name dynamically
            try:
                col_check = db.execute(text("""
                    SELECT COLUMN_NAME 
                    FROM INFORMATION_SCHEMA.COLUMNS
                    WHERE TABLE_NAME = 'journal_lines' 
                    AND COLUMN_NAME IN ('journal_entry_id', 'journal_id')
                    LIMIT 1
                """)).fetchone()
                col_name = col_check[0] if col_check else "journal_entry_id"
            except Exception:
                col_name = "journal_entry_id"

            try:
                rows = db.execute(text(f"""
                    SELECT 
                        coa.code,
                        coa.name,
                        jl.debit,
                        jl.credit,
                        jl.description
                    FROM journal_lines jl
                    JOIN chart_of_accounts coa ON coa.id = jl.account_id
                    WHERE jl.{col_name} = :journal_id
                    ORDER BY jl.id
                """), {"journal_id": payment.journal_entry_id}).fetchall()

                journal_lines = [
                    {
                        "code": row.code,
                        "name": row.name,
                        "debit": row.debit,
                        "credit": row.credit,
                        "description": row.description,
                    }
                    for row in rows
                ]
            except Exception as e:
                # Log but don't crash — PDF will generate without journal lines
                print(f"[WARN] Could not fetch journal lines for journal_entry_id={payment.journal_entry_id}: {e}")
                journal_lines = []

        # Generate PDF
        try:
            pdf_path = generate_agent_payment_voucher_pdf(payment, journal_lines)
        except Exception as e:
            raise ValueError(f"PDF generation failed: {e}")

        if not os.path.exists(pdf_path):
            raise ValueError(f"PDF file was not created at path: {pdf_path}")

        # Save a permanent copy
        save_dir = "images/agent-payment-receipt"
        os.makedirs(save_dir, exist_ok=True)

        saved_filename = f"AGENT_PAYMENT_{payment.voucher_number or payment.id}_{datetime.now().strftime('%Y%m%d_%H%M%S')}.pdf"
        saved_path = os.path.join(save_dir, saved_filename)

        try:
            import shutil
            shutil.copy2(pdf_path, saved_path)
        except Exception as e:
            print(f"[WARN] Could not save permanent copy: {e}")

        return FileResponse(
            path=pdf_path,
            filename=f"Agent_Payment_Voucher_{payment.voucher_number or payment.id}.pdf",
            media_type="application/pdf"
        )
    
    @staticmethod
    def create_international_payment(
        db: Session,
        purchase_db: Session,
        payment_waiting_id: int,
        payment_mode: str,
        ledger_account_id: int,
        bank_id: int,
        created_by: int
    ):

        from decimal import Decimal
        from sqlalchemy import text
        from app.models.ap.agent_payment import AgentPayment
        from app.models.payment_waiting_list import PaymentWaitingList
        from app.services.bank_slip_pdf_generator import BankSlipPDFGenerator
        from app.core.config import settings

        import os
        from datetime import datetime

        invoice = purchase_db.query(
            PaymentWaitingList
        ).filter(
            PaymentWaitingList.payment_waiting_id == payment_waiting_id,
            PaymentWaitingList.against_type == "AGENT_INVOICE"
        ).first()

        if not invoice:
            raise ValueError(
                f"Agent Invoice {payment_waiting_id} not found"
            )

        existing = db.query(
            AgentPayment
        ).filter(
            AgentPayment.payment_waiting_id == payment_waiting_id
        ).first()

        if existing:
            return {
                "success": False,
                "message": "Payment already exists",
                "payment_id": existing.id,
                "bank_slip_path": existing.bank_slip_path
            }

        amount = Decimal(
            str(
                invoice.total_amount
                or invoice.amount_need_to_pay
                or 0
            )
        )

        payment = AgentPayment(
            payment_waiting_id=payment_waiting_id,
            agent_key=invoice.forwarding_agent_key,
            company_key=invoice.company_key,
            invoice_number=invoice.invoice_number,
            invoice_date=invoice.invoice_date,
            amount=amount,
            payment_mode=payment_mode,
            ledger_account_id=ledger_account_id,
            bank_id=bank_id,
            payment_status="PAYMENT_CREATED",
            created_by=created_by
        )

        db.add(payment)
        db.flush()

        # --------------------------------------------------
        # Fetch Agent Details
        # --------------------------------------------------

        agent_row = purchase_db.execute(
            text(f"""
                SELECT
                    sa.name,
                    sa.address,
                    sa.account_number,
                    sa.swift_code,
                    sa.iban_code,
                    sa.bank_name
                FROM supporting_accounts sa
            """)
        )

        # --------------------------------------------------
        # Fetch Company Bank Details
        # --------------------------------------------------

        company_bank = db.execute(
            text("""
                SELECT
                    bank_name,
                    account_number
                FROM company_bank_accounts
                WHERE id = :bank_id
                LIMIT 1
            """),
            {
                "bank_id": bank_id
            }
        ).fetchone()

        # --------------------------------------------------
        # Generate Bank Slip
        # --------------------------------------------------

        slip_data = {
            "beneficiary_name":
                agent_row.name if agent_row else "N/A",

            "beneficiary_address":
                agent_row.address if agent_row else "",

            "bank_name":
                agent_row.bank_name if agent_row else "",

            "swift_code":
                agent_row.swift_code if agent_row else "",

            "account_number":
                agent_row.account_number if agent_row else "",

            "iban_code":
                agent_row.iban_code if agent_row else "",

            "amount_figures":
                f"{amount:,.2f} USD",

            "sender_name":
                "ALCHEM LTD",

            "sender_account":
                company_bank.account_number
                if company_bank else "",

            "motif":
                f"Agent Invoice Payment - {invoice.invoice_number}",

            "license_no":
                getattr(invoice, "license_number", "") or "",

            "date":
                datetime.now().strftime("%d/%m/%Y")
        }

        generator = BankSlipPDFGenerator("bcb")

        pdf_bytes = generator.generate_pdf(
            slip_data=slip_data
        )

        save_dir = "images/agent-bank-slips"

        os.makedirs(
            save_dir,
            exist_ok=True
        )

        filename = (
            f"AGENT_BANK_SLIP_"
            f"{payment.id}_"
            f"{datetime.now().strftime('%Y%m%d_%H%M%S')}.pdf"
        )

        filepath = os.path.join(
            save_dir,
            filename
        )

        with open(filepath, "wb") as f:
            f.write(pdf_bytes)

        payment.bank_slip_path = filepath

        # --------------------------------------------------
        # Update Inventory Payment Status
        # --------------------------------------------------

        purchase_db.execute(
            text("""
                UPDATE payment_waiting_list
                SET
                    payment_status='PAYMENT_CREATED',
                    updated_at=NOW()
                WHERE payment_waiting_id=:id
            """),
            {
                "id": payment_waiting_id
            }
        )

        purchase_db.commit()

        db.commit()

        db.refresh(payment)

        return {
            "success": True,
            "payment_id": payment.id,
            "status": payment.payment_status,
            "bank_slip_generated": True,
            "bank_slip_path": filepath,
            "bank_slip_url":
                f"/api/v1/agent-payments/{payment.id}/bank-slip",
            "message":
                "International Agent Payment Created Successfully"
        }
    
    @staticmethod
    def generate_bank_slip(
        payment_id: int,
        user_id: int,
        db: Session
    ):
        try:
            payment = db.query(AgentPayment).filter(AgentPayment.id == payment_id).first()
            if not payment:
                raise ValueError(f"Payment {payment_id} not found")

            if payment.payment_status != 'PAYMENT_CREATED':
                raise ValueError(f"Cannot generate slip. Current status: {payment.payment_status}")

            # Fetch necessary data for slip
            # (You can enhance this query as needed)
            agent_data = db.execute(
                text(f"""
                    SELECT
                        p.invoice_number,
                        p.amount,
                        sa.name AS beneficiary_name,
                        sa.address AS beneficiary_address
                    FROM agent_payments p
                    LEFT JOIN {settings.INVENTORY_DB_NAME}.supporting_accounts sa
                        ON sa.supporting_accounts_key = p.agent_key
                    WHERE p.id = :pid
                """),
                {"pid": payment_id}
            ).fetchone()

            if not agent_data:
                raise ValueError("Agent data not found")

            slip_data = {
                "beneficiary_name": agent_data.beneficiary_name or "N/A",
                "beneficiary_address": agent_data.beneficiary_address or "",
                "bank_name": "",
                "swift_code": "",
                "account_number": "",
                "iban_code": "",
                "amount_letters": "AMOUNT IN WORDS",
                "amount_figures": f"{float(agent_data.amount or 0):,.2f} USD",
                "sender_name": "ALCHEM LTD",
                "sender_account": "Your Company Bank Account",
                "motif": f"Payment for Agent Invoice {agent_data.invoice_number}",
                "date": datetime.now().strftime("%d/%m/%Y"),
                "license_no": "",
            }

            generator = BankSlipPDFGenerator(bank_template='bcb')
            pdf_bytes = generator.generate_pdf(slip_data)

            # Save file
            save_dir = "images/agent-bank-slips"
            os.makedirs(save_dir, exist_ok=True)
            
            filename = f"AGENT_BANK_SLIP_{payment.id}_{datetime.now().strftime('%Y%m%d_%H%M%S')}.pdf"
            filepath = os.path.join(save_dir, filename)

            with open(filepath, "wb") as f:
                f.write(pdf_bytes)

            # Update database
            payment.bank_slip_path = filepath
            payment.payment_status = 'BANK_SLIP_GENERATED'

            db.execute(
                text("""
                    UPDATE payment_waiting_list
                    SET payment_status = 'BANK_SLIP_GENERATED',
                        updated_at = NOW()
                    WHERE payment_waiting_id = :waiting_id
                """),
                {"waiting_id": payment.payment_waiting_id}
            )

            payment.updated_at = datetime.utcnow()
            db.commit()

            return {
                "success": True,
                "message": "Bank slip generated successfully",
                "bank_slip_path": filepath
            }

        except Exception as e:
            db.rollback()
            raise
        finally:
            db.close()

    @staticmethod
    def download_bank_slip(payment_id: int, db: Session):
        """Download bank slip with proper error handling"""
        payment = db.query(AgentPayment).filter(AgentPayment.id == payment_id).first()
        if not payment:
            raise HTTPException(status_code=404, detail="Payment not found")

        slip_path = payment.bank_slip_path
        if not slip_path:
            raise HTTPException(status_code=404, detail="Bank slip not generated yet")

        if not os.path.exists(slip_path):
            raise HTTPException(status_code=404, detail=f"File not found on server: {slip_path}")

        return FileResponse(
            path=slip_path,
            filename=f"Agent_Bank_Slip_{payment.invoice_number or payment.id}.pdf",
            media_type="application/pdf"
        )

    @staticmethod
    def confirm_payment(
        db: Session,
        purchase_db: Session,
        payment_id: int,
        utr_no: str,
        transaction_no: str,
        transaction_date: str,
        remarks: str,
        payment_proof: UploadFile,
        user_id: int
    ):
        payment = db.query(AgentPayment).filter(
            AgentPayment.id == payment_id
        ).first()

        if not payment:
            raise ValueError("Payment not found")

        if payment.payment_status != "BANK_SLIP_GENERATED":
            raise ValueError(
                f"Cannot confirm payment. Current status: {payment.payment_status}"
            )

        # Save uploaded proof
        upload_dir = "images/payment-proofs"
        os.makedirs(upload_dir, exist_ok=True)

        extension = os.path.splitext(payment_proof.filename)[1]

        filename = (
            f"PAYMENT_PROOF_{payment.id}_"
            f"{datetime.now().strftime('%Y%m%d_%H%M%S')}"
            f"{extension}"
        )

        filepath = os.path.join(upload_dir, filename)

        with open(filepath, "wb") as buffer:
            buffer.write(payment_proof.file.read())

        payment.utr_no = utr_no
        payment.transaction_no = transaction_no
        payment.transaction_date = datetime.fromisoformat(
            transaction_date.replace("Z", "+00:00")
        )
        payment.payment_proof_path = filepath
        payment.payment_confirmed_by = user_id
        payment.payment_confirmed_at = datetime.utcnow()
        payment.payment_remarks = remarks

        payment.payment_status = "PAID"

        purchase_db.execute(
            text("""
                UPDATE payment_waiting_list
                SET payment_status = 'PAID',
                    status = 'PAID'
                WHERE payment_waiting_id = :waiting_id
            """),
            {
                "waiting_id": payment.payment_waiting_id
            }
        )

        purchase_db.commit()

        return {
            "success": True,
            "message": "Payment confirmed successfully"
        }