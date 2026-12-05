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
