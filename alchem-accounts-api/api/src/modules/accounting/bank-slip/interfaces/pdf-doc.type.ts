// interfaces/pdf-doc.type.ts
import PDFDocument from 'pdfkit';

/**
 * Derives the document instance type directly from the pdfkit constructor,
 * instead of relying on the global `PDFKit` ambient namespace (which requires
 * @types/pdfkit to be resolved correctly and breaks silently otherwise).
 */
export type PdfDoc = InstanceType<typeof PDFDocument>;