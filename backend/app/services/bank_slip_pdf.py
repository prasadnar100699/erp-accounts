# backend/app/services/bank_slip_pdf.py
"""
Bank Slip PDF generation service using ReportLab
Generates DEMANDE DE TRANSFERT (Bank Transfer Request) PDFs
Matches official BCB Burundi bank slip format
"""
import os
from io import BytesIO
from datetime import datetime
from decimal import Decimal
from app.utils.amount_words import amount_to_words
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm, inch
from reportlab.lib import colors
from reportlab.platypus import SimpleDocTemplate, Table, TableStyle, Paragraph, Spacer, PageBreak
from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT
from reportlab.platypus import Image


class BankSlipPDFGenerator:
    """Generate bank slip PDFs matching different bank formats"""
    
    # Supported bank templates
    SUPPORTED_BANKS = {
        'bcb': 'Banque de la Republique du Burundi (BCB Bank)',
        # Future: add more banks here
        # 'bid': 'Banque Immobilière du Burundi',
        # 'crdb': 'Commercial and Development Bank',
    }
    
    def __init__(self, bank_template: str = 'bcb'):
        self.page_width, self.page_height = A4
        self.margin = 10 * mm
        self.bank_template = bank_template.lower()
        
        if self.bank_template not in self.SUPPORTED_BANKS:
            raise ValueError(f"Unsupported bank template: {bank_template}. Supported: {list(self.SUPPORTED_BANKS.keys())}")
        
    def generate_pdf(self, slip_data: dict = None) -> bytes:
        """
        Generate a bank slip PDF and return as bytes
        
        Args:
            slip_data: Dictionary with slip details (optional, uses defaults if not provided)
            
        Returns:
            PDF content as bytes
        """
        if slip_data is None:
            slip_data = self._get_default_slip_data()
            
        # Route to appropriate bank template
        if self.bank_template == 'bcb':
            return self._generate_bcb_slip(slip_data)
        else:
            raise ValueError(f"No generator for template: {self.bank_template}")
    
    def _generate_bcb_slip(self, slip_data: dict) -> bytes:
        """Generate BCB Burundi bank slip PDF"""
        
        # Create PDF buffer
        buffer = BytesIO()
        
        # Create document with narrower margins to match official format
        doc = SimpleDocTemplate(
            buffer,
            pagesize=A4,
            rightMargin=self.margin,
            leftMargin=self.margin,
            topMargin=self.margin,
            bottomMargin=self.margin,
        )
        
        # Build content
        elements = []
        elements.extend(self._build_header(slip_data))
        elements.extend(self._build_beneficiary_section(slip_data))
        elements.extend(self._build_bank_section(slip_data))
        elements.extend(self._build_amount_section(slip_data))
        elements.extend(self._build_sender_section(slip_data))
        elements.extend(self._build_signature_section(slip_data))
        elements.extend(self._build_bank_reserves_section(slip_data))
        
        # Build PDF
        doc.build(elements)
        
        # Get bytes
        pdf_bytes = buffer.getvalue()
        buffer.close()
        
        return pdf_bytes
    
    def _get_default_slip_data(self) -> dict:
        """Return default sample data matching BCB format"""
        # Prefer generating amount in words via canonical utility. If the
        # utility or currency lookup is not available (e.g., in minimal/demo
        # environments), fall back to a static English example string.
        amount_figures = '8,500,000.00 BIF'
        try:
            amount_value = Decimal('8500000.00')
            # Use currency code extracted from figures (last token)
            currency_code = amount_figures.split()[-1]
            amount_letters = amount_to_words(amount_value, currency_code)
        except Exception:
            amount_letters = 'EIGHT MILLION FIVE HUNDRED THOUSAND BURUNDIAN FRANCS ONLY'

        return {
            'beneficiary_name': 'ABC International Trading Ltd',
            'beneficiary_address': '123 Kibuye, Bujumbura',
            'bank_name': 'Banque de la Republique du Burundi',
            'swift_code': 'BCBIBIDA',
            'account_number': '1234567890123456',
            'iban_code': 'BI76BCBR123456789012',
            'amount_letters': amount_letters,
            'amount_figures': amount_figures,
            'sender_name': 'Alchem Industries SURL',
            'sender_address': '13, rue de la victoire, P.O. Box 2491 Bujumbura, Burundi',
            'sender_phone': 'Tel: +257 79 08 08 08',
            'sender_email': 'Email: brian.rasquinha@alchemburundi.com',
            'sender_account': '01100162846-95 [USD]',
            'motif': 'Payment In Advance PFI No: [ProformaNumber From Payment waiting list , Amount]',
            'date': datetime.now().strftime('%d/%m/%Y'),
            'bif_account': '[Company BIF account Number]',
            'license_no': '[License should be reflect from payment waiting list]',
        }
    
    def _build_header(self, data: dict) -> list:
        """Build document header with BCB logo and title"""
        elements = []
        styles = getSampleStyleSheet()

        # Logo temporarily disabled
        # Uncomment and fix path later if required

        # Title: DEMANDE DE TRANSFERT
        title_style = ParagraphStyle(
            'TitleStyle',
            parent=styles['Normal'],
            fontSize=14,
            fontName='Helvetica-Bold',
            alignment=TA_CENTER,
        )

        elements.append(
            Paragraph(
                'DEMANDE DE TRANSFERT',
                title_style
            )
        )

        elements.append(
            Spacer(
                1,
                0.15 * inch
            )
        )

        # Subtitle
        subtitle_style = ParagraphStyle(
            'SubtitleStyle',
            parent=styles['Normal'],
            fontSize=9,
            fontName='Helvetica',
            alignment=TA_LEFT,
            textColor=colors.HexColor('#000000'),
        )

        subtitle_text = (
            "Je prie la Banque de Crédit de Bujumbura "
            "d'effectuer le transfert suivant :"
        )

        elements.append(
            Paragraph(
                subtitle_text,
                subtitle_style
            )
        )

        elements.append(
            Spacer(
                1,
                0.1 * inch
            )
        )

        return elements
        
        # Title: DEMANDE DE TRANSFERT
        title_style = ParagraphStyle(
            'TitleStyle',
            parent=styles['Normal'],
            fontSize=14,
            fontName='Helvetica-Bold',
            alignment=TA_CENTER,
        )
        elements.append(Paragraph('DEMANDE DE TRANSFERT', title_style))
        elements.append(Spacer(1, 0.15 * inch))
        
        # Subtitle
        subtitle_style = ParagraphStyle(
            'SubtitleStyle',
            parent=styles['Normal'],
            fontSize=9,
            fontName='Helvetica',
            alignment=TA_LEFT,
            textColor=colors.HexColor('#000000'),
        )
        subtitle_text = "Je prie la Banque de Crédit de Bujumbura d'effectuer le transfert suivant :"
        elements.append(Paragraph(subtitle_text, subtitle_style))
        elements.append(Spacer(1, 0.1 * inch))
        
        return elements
    
    def _build_beneficiary_section(self, data: dict) -> list:
        """Build beneficiary section"""
        elements = []
        
        # Section header
        beneficiary_data = [
            ['BÉNÉFICIAIRE', '(ÉCRIRE EN MAJUSCULES)'],
            ['NOM & PRENOM', data.get('beneficiary_name', 'N/A')],
            ['ADRESSE', data.get('beneficiary_address', 'N/A')],
        ]
        
        table = Table(beneficiary_data, colWidths=[2.0 * inch, 4.2 * inch])
        table.setStyle(TableStyle([
            ('BACKGROUND', (0, 0), (1, 0), colors.HexColor('#D3D3D3')),
            ('TEXTCOLOR', (0, 0), (1, 0), colors.black),
            ('ALIGN', (0, 0), (-1, -1), 'LEFT'),
            ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
            ('FONTNAME', (0, 0), (0, -1), 'Helvetica-Bold'),
            ('FONTSIZE', (0, 0), (-1, -1), 8),
            ('BOTTOMPADDING', (0, 0), (-1, -1), 4),
            ('TOPPADDING', (0, 0), (-1, -1), 4),
            ('LEFTPADDING', (0, 0), (-1, -1), 4),
            ('RIGHTPADDING', (0, 0), (-1, -1), 4),
            ('GRID', (0, 0), (-1, -1), 0.5, colors.black),
        ]))
        
        elements.append(table)
        elements.append(Spacer(1, 0.08 * inch))
        
        return elements
    
    def _build_bank_section(self, data: dict) -> list:
        """Build bank details section"""
        elements = []
        
        bank_data = [
            ['BANQUE', data.get('bank_name', 'N/A')],
            ['CODE SWIFT/BIC', data.get('swift_code', 'N/A')],
            ['COMPTE / IBAN', data.get('account_number', 'N/A')],
            ['IBAN CODE', data.get('iban_code', 'N/A')],
        ]
        
        table = Table(bank_data, colWidths=[2.0 * inch, 4.2 * inch])
        table.setStyle(TableStyle([
            ('ALIGN', (0, 0), (-1, -1), 'LEFT'),
            ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
            ('FONTNAME', (0, 0), (0, -1), 'Helvetica-Bold'),
            ('FONTSIZE', (0, 0), (-1, -1), 8),
            ('BOTTOMPADDING', (0, 0), (-1, -1), 4),
            ('TOPPADDING', (0, 0), (-1, -1), 4),
            ('LEFTPADDING', (0, 0), (-1, -1), 4),
            ('RIGHTPADDING', (0, 0), (-1, -1), 4),
            ('GRID', (0, 0), (-1, -1), 0.5, colors.black),
        ]))
        
        elements.append(table)
        elements.append(Spacer(1, 0.08 * inch))
        
        return elements
    
    def _build_amount_section(self, data: dict) -> list:
        """Build amount section"""
        elements = []
        
        amount_data = [
            ['MONTANT (EN LETTRES)', data.get('amount_letters', 'N/A')],
            ['MONTANT (EN CHIFFRES)', data.get('amount_figures', 'N/A')],
        ]
        
        table = Table(amount_data, colWidths=[2.0 * inch, 4.2 * inch])
        table.setStyle(TableStyle([
            ('ALIGN', (0, 0), (-1, -1), 'LEFT'),
            ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
            ('FONTNAME', (0, 0), (0, -1), 'Helvetica-Bold'),
            ('FONTSIZE', (0, 0), (-1, -1), 8),
            ('BOTTOMPADDING', (0, 0), (-1, -1), 4),
            ('TOPPADDING', (0, 0), (-1, -1), 4),
            ('LEFTPADDING', (0, 0), (-1, -1), 4),
            ('RIGHTPADDING', (0, 0), (-1, -1), 4),
            ('GRID', (0, 0), (-1, -1), 0.5, colors.black),
        ]))
        
        elements.append(table)
        elements.append(Spacer(1, 0.08 * inch))
        
        return elements
    
    def _build_sender_section(self, data: dict) -> list:
        """Build sender/payer section"""
        elements = []
        
        sender_data = [
            ['DONNEUR D\'ORDRE', '(ÉCRIRE EN MAJUSCULES)'],
            ['NOM & PRENOM', data.get('sender_name', 'N/A')],
            ['ADRESSE', data.get('sender_address', 'N/A')],
            ['TELEPHONE ET E-MAIL', f"{data.get('sender_phone', 'N/A')}\n{data.get('sender_email', 'N/A')}"],
            ['COMPTE A DÉBITER', data.get('sender_account', 'N/A')],
            ['MOTIF', data.get('motif', 'Payment for invoices')],
        ]
        
        table = Table(sender_data, colWidths=[2.0 * inch, 4.2 * inch])
        table.setStyle(TableStyle([
            ('BACKGROUND', (0, 0), (1, 0), colors.HexColor('#D3D3D3')),
            ('TEXTCOLOR', (0, 0), (1, 0), colors.black),
            ('ALIGN', (0, 0), (-1, -1), 'LEFT'),
            ('VALIGN', (0, 0), (-1, -1), 'TOP'),
            ('FONTNAME', (0, 0), (0, -1), 'Helvetica-Bold'),
            ('FONTSIZE', (0, 0), (-1, -1), 8),
            ('BOTTOMPADDING', (0, 0), (-1, -1), 4),
            ('TOPPADDING', (0, 0), (-1, -1), 4),
            ('LEFTPADDING', (0, 0), (-1, -1), 4),
            ('RIGHTPADDING', (0, 0), (-1, -1), 4),
            ('GRID', (0, 0), (-1, -1), 0.5, colors.black),
        ]))
        
        elements.append(table)
        elements.append(Spacer(1, 0.08 * inch))
        
        return elements
    
    def _build_signature_section(self, data: dict) -> list:
        """Build date and signature section"""
        elements = []
        
        sig_data = [
            ['DATE', data.get('date', 'N/A')],
            ['SIGNATURE', ''],
        ]
        
        table = Table(sig_data, colWidths=[2.0 * inch, 4.2 * inch])
        table.setStyle(TableStyle([
            ('ALIGN', (0, 0), (-1, -1), 'LEFT'),
            ('VALIGN', (0, 0), (-1, 0), 'MIDDLE'),
            ('VALIGN', (0, 1), (-1, 1), 'BOTTOM'),
            ('FONTNAME', (0, 0), (0, -1), 'Helvetica-Bold'),
            ('FONTSIZE', (0, 0), (-1, -1), 8),
            ('BOTTOMPADDING', (0, 0), (-1, -1), 4),
            ('TOPPADDING', (0, 0), (-1, -1), 4),
            ('LEFTPADDING', (0, 0), (-1, -1), 4),
            ('RIGHTPADDING', (0, 0), (-1, -1), 4),
            ('GRID', (0, 0), (-1, -1), 0.5, colors.black),
            ('HEIGHT', (0, 1), (-1, 1), 0.6 * inch),
        ]))
        
        elements.append(table)
        elements.append(Spacer(1, 0.15 * inch))
        
        return elements
    
    def _build_bank_reserves_section(self, data: dict) -> list:
        """Build bank reserves section (footer)"""
        elements = []
        styles = getSampleStyleSheet()
        
        # Section title
        reserves_style = ParagraphStyle(
            'ReservesStyle',
            parent=styles['Normal'],
            fontSize=8,
            fontName='Helvetica-Bold',
            alignment=TA_LEFT,
        )
        elements.append(Paragraph('RÉSERVES AUX INDICATIONS DE LA BANQUE', reserves_style))
        elements.append(Spacer(1, 0.05 * inch))
        
        # Grid section
        grid_data = [
            ['GRILLE D\'ENTRÉE', 'POSITIONNEMENT', f"License No.: {data.get('license_no', 'N/A')}"],
            ['', '', 'BIF A/c No.: ' + data.get('bif_account', 'N/A')],
        ]
        
        table = Table(grid_data, colWidths=[1.8 * inch, 1.8 * inch, 2.6 * inch])
        table.setStyle(TableStyle([
            ('ALIGN', (0, 0), (-1, -1), 'LEFT'),
            ('VALIGN', (0, 0), (-1, -1), 'TOP'),
            ('FONTNAME', (0, 0), (-1, -1), 'Helvetica'),
            ('FONTSIZE', (0, 0), (-1, -1), 7),
            ('BOTTOMPADDING', (0, 0), (-1, -1), 3),
            ('TOPPADDING', (0, 0), (-1, -1), 3),
            ('LEFTPADDING', (0, 0), (-1, -1), 3),
            ('RIGHTPADDING', (0, 0), (-1, -1), 3),
            ('GRID', (0, 0), (-1, -1), 0.5, colors.black),
        ]))
        
        elements.append(table)
        elements.append(Spacer(1, 0.1 * inch))
        
        # Bank footer info
        footer_style = ParagraphStyle(
            'FooterStyle',
            parent=styles['Normal'],
            fontSize=6,
            fontName='Helvetica',
            alignment=TA_CENTER,
            textColor=colors.HexColor('#666666'),
        )
        footer_text = "Siège social: Bd. Patrice Emery LUMUMBA B.P. 390 - Bujumbura - BURUNDI TEL: (+257)-22-20-11 | tarif - (+257)-22-20-11 | tarif<br/>Site web: www.bcb.bi-me-mail: info@bcb.bi- SWIFT: BCBIBIDAcc.: 1558mnPT 4000004509"
        elements.append(Paragraph(footer_text, footer_style))
        
        return elements
