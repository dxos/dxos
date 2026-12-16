//
// Copyright 2026 DXOS.org
//

import { deflateSync } from 'node:zlib';

/**
 * Files whose content a model can only learn by looking at them: built here, byte for byte, so an eval needs no binary
 * fixture and a program reading the bytes finds no plain text to print instead.
 */

/** 5×7 glyphs, one string per row, `1` for ink. */
const GLYPHS: Record<string, readonly string[]> = {
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
};

const GLYPH_WIDTH = 5;
const GLYPH_HEIGHT = 7;
const SCALE = 12;
const MARGIN = 2;

/** A grayscale PNG of `word` in block capitals, black on white; only the letters in {@link GLYPHS} can be drawn. */
export const renderWordPng = (word: string): Uint8Array => {
  const letters = [...word].map((letter) => {
    const glyph = GLYPHS[letter];
    if (glyph === undefined) {
      throw new Error(`No glyph for "${letter}".`);
    }
    return glyph;
  });
  const columns = MARGIN * 2 + letters.length * (GLYPH_WIDTH + 1) - 1;
  const rows = MARGIN * 2 + GLYPH_HEIGHT;
  const width = columns * SCALE;
  const height = rows * SCALE;
  const inked = (x: number, y: number): boolean => {
    const cellX = Math.floor(x / SCALE) - MARGIN;
    const cellY = Math.floor(y / SCALE) - MARGIN;
    if (cellX < 0 || cellY < 0 || cellY >= GLYPH_HEIGHT) {
      return false;
    }
    const letter = letters[Math.floor(cellX / (GLYPH_WIDTH + 1))];
    const column = cellX % (GLYPH_WIDTH + 1);
    return letter !== undefined && column < GLYPH_WIDTH && letter[cellY][column] === '1';
  };

  // Each scanline starts with its filter type (0, none).
  const raw = new Uint8Array(height * (width + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (width + 1)] = 0;
    for (let x = 0; x < width; x++) {
      raw[y * (width + 1) + 1 + x] = inked(x, y) ? 0 : 255;
    }
  }

  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header.set([8, 0, 0, 0, 0], 8); // 8-bit grayscale, deflate, adaptive filtering, no interlace.
  return concat([
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', new Uint8Array(deflateSync(raw))),
    chunk('IEND', new Uint8Array()),
  ]);
};

/**
 * A one-page PDF showing `lines` in Helvetica. The page's content stream is Flate-compressed and its strings are hex,
 * so the text appears nowhere in the file's bytes.
 */
export const renderPdf = (lines: readonly string[]): Uint8Array => {
  const hex = (text: string) => [...new TextEncoder().encode(text)].map((byte) => byte.toString(16).padStart(2, '0'));
  const content = [
    'BT',
    '/F1 14 Tf',
    '72 720 Td',
    '18 TL',
    ...lines.map((line) => `<${hex(line).join('')}> Tj T*`),
    'ET',
  ].join('\n');
  const stream = new Uint8Array(deflateSync(new TextEncoder().encode(content)));

  const objects: Uint8Array[] = [
    text('<< /Type /Catalog /Pages 2 0 R >>'),
    text('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'),
    text(
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    ),
    text('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'),
    concat([text(`<< /Length ${stream.length} /Filter /FlateDecode >>\nstream\n`), stream, text('\nendstream')]),
  ];

  const parts: Uint8Array[] = [text('%PDF-1.4\n')];
  const offsets: number[] = [];
  let length = parts[0].length;
  objects.forEach((body, index) => {
    offsets.push(length);
    const object = concat([text(`${index + 1} 0 obj\n`), body, text('\nendobj\n')]);
    parts.push(object);
    length += object.length;
  });
  const xref = [
    'xref',
    `0 ${objects.length + 1}`,
    '0000000000 65535 f ',
    ...offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n `),
    'trailer',
    `<< /Size ${objects.length + 1} /Root 1 0 R >>`,
    'startxref',
    String(length),
    '%%EOF',
  ].join('\n');
  parts.push(text(`${xref}\n`));
  return concat(parts);
};

const text = (value: string): Uint8Array => new TextEncoder().encode(value);

const concat = (parts: readonly Uint8Array[]): Uint8Array => {
  const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
};

const chunk = (type: string, data: Uint8Array): Uint8Array => {
  const typed = concat([text(type), data]);
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set(typed, 4);
  view.setUint32(8 + data.length, crc32(typed));
  return out;
};

const CRC_TABLE = Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++) {
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  }
  return value >>> 0;
});

const crc32 = (bytes: Uint8Array): number => {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
};

/** One cell of a generated worksheet: text, a number shown to two decimals, or a date-time. */
export type SheetCell = string | { readonly amount: number } | { readonly date: Date };

const MAIN_NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE_REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';

const xmlPart = (body: string) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${body}`;

const escapeXml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Excel's day count since 1899-12-30, the date a serial of 0 stands for; the fraction is the time of day. */
const excelSerial = (date: Date): number => (date.getTime() - Date.UTC(1899, 11, 30)) / 86_400_000;

/**
 * A one-sheet XLSX written from the OOXML parts directly, as a broker's export is: text in the shared-strings table,
 * dates as serial numbers carrying a date format, amounts as numbers with a two-decimal format. Reading it right means
 * reading the styles, which hand-parsing the XML tends to get wrong.
 */
export const renderXlsx = (sheetName: string, rows: readonly (readonly SheetCell[])[]): Uint8Array => {
  const strings: string[] = [];
  const stringIndex = (value: string) => {
    const index = strings.indexOf(value);
    return index >= 0 ? index : strings.push(value) - 1;
  };
  const sheetRows = rows
    .map((row, rowIndex) => {
      const cells = row
        .map((cell, columnIndex) => {
          const ref = `${String.fromCharCode(65 + columnIndex)}${rowIndex + 1}`;
          if (typeof cell === 'string') {
            return `<c r="${ref}" t="s"><v>${stringIndex(cell)}</v></c>`;
          }
          if ('amount' in cell) {
            return `<c r="${ref}" s="2"><v>${cell.amount}</v></c>`;
          }
          return `<c r="${ref}" s="1"><v>${excelSerial(cell.date)}</v></c>`;
        })
        .join('');
      return `<row r="${rowIndex + 1}">${cells}</row>`;
    })
    .join('');
  const contentType = (part: string, type: string) =>
    `<Override PartName="${part}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.${type}+xml"/>`;
  return renderZip([
    {
      path: '[Content_Types].xml',
      data: xmlPart(
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
          '<Default Extension="xml" ContentType="application/xml"/>' +
          contentType('/xl/workbook.xml', 'sheet.main') +
          contentType('/xl/worksheets/sheet1.xml', 'worksheet') +
          contentType('/xl/styles.xml', 'styles') +
          contentType('/xl/sharedStrings.xml', 'sharedStrings') +
          '</Types>',
      ),
    },
    {
      path: '_rels/.rels',
      data: xmlPart(
        `<Relationships xmlns="${PACKAGE_REL_NS}">` +
          `<Relationship Id="rId1" Type="${REL_NS}/officeDocument" Target="xl/workbook.xml"/>` +
          '</Relationships>',
      ),
    },
    {
      path: 'xl/workbook.xml',
      data: xmlPart(
        `<workbook xmlns="${MAIN_NS}" xmlns:r="${REL_NS}"><sheets>` +
          `<sheet name="${escapeXml(sheetName)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
      ),
    },
    {
      path: 'xl/_rels/workbook.xml.rels',
      data: xmlPart(
        `<Relationships xmlns="${PACKAGE_REL_NS}">` +
          `<Relationship Id="rId1" Type="${REL_NS}/worksheet" Target="worksheets/sheet1.xml"/>` +
          `<Relationship Id="rId2" Type="${REL_NS}/styles" Target="styles.xml"/>` +
          `<Relationship Id="rId3" Type="${REL_NS}/sharedStrings" Target="sharedStrings.xml"/>` +
          '</Relationships>',
      ),
    },
    {
      path: 'xl/styles.xml',
      data: xmlPart(
        `<styleSheet xmlns="${MAIN_NS}">` +
          '<numFmts count="2"><numFmt numFmtId="164" formatCode="dd.mm.yyyy hh:mm:ss"/>' +
          '<numFmt numFmtId="165" formatCode="0.00"/></numFmts>' +
          '<fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>' +
          '<fills count="1"><fill><patternFill patternType="none"/></fill></fills>' +
          '<borders count="1"><border/></borders>' +
          '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
          '<cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
          '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
          '<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>' +
          '</styleSheet>',
      ),
    },
    {
      path: 'xl/sharedStrings.xml',
      data: xmlPart(
        `<sst xmlns="${MAIN_NS}" count="${strings.length}" uniqueCount="${strings.length}">` +
          strings.map((value) => `<si><t>${escapeXml(value)}</t></si>`).join('') +
          '</sst>',
      ),
    },
    {
      path: 'xl/worksheets/sheet1.xml',
      data: xmlPart(`<worksheet xmlns="${MAIN_NS}"><sheetData>${sheetRows}</sheetData></worksheet>`),
    },
  ]);
};

/** A zip archive of `entries`, stored uncompressed: every reader accepts it, and nothing here needs a deflater. */
export const renderZip = (
  entries: readonly { readonly path: string; readonly data: string | Uint8Array }[],
): Uint8Array => {
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = text(entry.path);
    const data = typeof entry.data === 'string' ? text(entry.data) : entry.data;
    const crc = crc32(data);
    const local = new Uint8Array(30 + name.length);
    const localView = new DataView(local.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(4, 20, true);
    localView.setUint32(14, crc, true);
    localView.setUint32(18, data.length, true);
    localView.setUint32(22, data.length, true);
    localView.setUint16(26, name.length, true);
    local.set(name, 30);
    const central = new Uint8Array(46 + name.length);
    const centralView = new DataView(central.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(4, 20, true);
    centralView.setUint16(6, 20, true);
    centralView.setUint32(16, crc, true);
    centralView.setUint32(20, data.length, true);
    centralView.setUint32(24, data.length, true);
    centralView.setUint16(28, name.length, true);
    centralView.setUint32(42, offset, true);
    central.set(name, 46);
    locals.push(local, data);
    centrals.push(central);
    offset += local.length + data.length;
  }
  const directory = concat(centrals);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(8, entries.length, true);
  endView.setUint16(10, entries.length, true);
  endView.setUint32(12, directory.length, true);
  endView.setUint32(16, offset, true);
  return concat([...locals, directory, end]);
};
