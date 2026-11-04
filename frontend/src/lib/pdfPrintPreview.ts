export async function openPdfPrintPreview(
  loadPdf: () => Promise<Blob>,
): Promise<void> {
  const previewWindow = window.open('about:blank', '_blank');
  if (!previewWindow) {
    throw new Error('Allow pop-ups to open the PDF print preview');
  }

  previewWindow.document.title = 'Preparing print preview';
  previewWindow.document.body.textContent = 'Preparing PDF print preview...';
  previewWindow.opener = null;

  try {
    const pdf = await loadPdf();
    const blob =
      pdf.type === 'application/pdf'
        ? pdf
        : new Blob([pdf], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);

    let printStarted = false;
    const printPdf = () => {
      if (printStarted || previewWindow.closed) return;
      printStarted = true;
      previewWindow.focus();
      previewWindow.print();
    };

    previewWindow.onload = () => {
      window.setTimeout(printPdf, 500);
    };
    previewWindow.location.replace(url);
    window.setTimeout(printPdf, 1500);
    window.setTimeout(() => URL.revokeObjectURL(url), 10 * 60 * 1000);
  } catch (error) {
    previewWindow.close();
    throw error;
  }
}
