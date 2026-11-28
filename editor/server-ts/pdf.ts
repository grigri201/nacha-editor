/** PDF.js runs outside database transactions. Extraction failure remains an upload status. */
export async function extractPdf(data:Uint8Array):Promise<string[]> {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = getDocument({data:new Uint8Array(data),useSystemFonts:false,disableFontFace:true,verbosity:0});
  try {
    const document = await task.promise,pages:string[] = [];
    for (let n=1;n<=document.numPages;n++) {
      const page = await document.getPage(n),content = await page.getTextContent(); let text = '';
      for (const item of content.items) if ('str' in item) text += item.str+(item.hasEOL ? '\n' : '');
      pages.push(text); page.cleanup();
    }
    return pages;
  } finally {await task.destroy();}
}
