/** Minimal synthetic PDF generated without Python or real module content. */
export function syntheticPdf():Uint8Array {
  const stream = 'BT /F1 12 Tf 20 100 Td (Synthetic PDF text) Tj ET';
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`];
  let body = '%PDF-1.4\n'; const offsets = [0];
  objects.forEach((o,i) => {offsets.push(Buffer.byteLength(body)); body += `${i+1} 0 obj\n${o}\nendobj\n`;});
  const xref = Buffer.byteLength(body); body += `xref\n0 6\n0000000000 65535 f \n`+offsets.slice(1).map(n => String(n).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body);
}
