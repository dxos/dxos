//
// Copyright 2026 DXOS.org
//

/** One line of text on a page. */
export type PdfLine = {
  readonly text: string;
  /** `sans` is Helvetica, `bold` Helvetica-Bold, `mono` Courier, so columns of figures align. */
  readonly font?: 'sans' | 'bold' | 'mono';
  readonly size?: number;
  /** Space above the line, in points; defaults to the line's size plus a third. */
  readonly gap?: number;
};

const FONTS = { sans: 'F1', bold: 'F2', mono: 'F3' } as const;
const PAGE = { width: 612, height: 792, margin: 54 } as const;

/** Escapes text for a PDF literal string; the builder writes ASCII only, so no other encoding is needed. */
const literal = (text: string) => `(${text.replace(/[\\()]/g, (char) => `\\${char}`).replace(/[^\x20-\x7e]/g, '?')})`;

/**
 * Builds a one-page PDF 1.4 of text lines in the standard fonts, which every reader (and a model reading the file)
 * extracts text from. Hand-written because no PDF writer is in the workspace catalog, and the statement needs only
 * positioned text.
 */
export const buildPdf = (lines: readonly PdfLine[], { title }: { readonly title?: string } = {}): Uint8Array => {
  let y = PAGE.height - PAGE.margin;
  const ops = lines.map(({ text, font = 'sans', size = 10, gap }, index) => {
    y -= index === 0 ? size : (gap ?? size + size / 3);
    return `BT /${FONTS[font]} ${size} Tf ${PAGE.margin} ${y.toFixed(1)} Td ${literal(text)} Tj ET`;
  });
  const content = ops.join('\n');

  const font = (name: string) => `<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.width} ${PAGE.height}] ` +
      '/Resources << /Font << /F1 4 0 R /F2 5 0 R /F3 6 0 R >> >> /Contents 7 0 R >>',
    font('Helvetica'),
    font('Helvetica-Bold'),
    font('Courier'),
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    `<< /Producer (stories-finance) ${title ? `/Title ${literal(title)} ` : ''}>>`,
  ];

  let body = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = body.length;
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  body += offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${objects.length} 0 R >>\n`;
  body += `startxref\n${xref}\n%%EOF\n`;
  // Every byte is ASCII, so string offsets are byte offsets.
  return new TextEncoder().encode(body);
};
