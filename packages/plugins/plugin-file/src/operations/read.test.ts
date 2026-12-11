//
// Copyright 2026 DXOS.org
//

import * as XLSX from '@e965/xlsx';
import { zipSync } from 'fflate';
import { describe, test } from 'vitest';

import * as Operation from '@dxos/compute/Operation';
import { Blob, Ref } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as ClientEvents from '@dxos/plugin-client/ClientEvents';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import * as Harness from '@dxos/plugin-testing/Harness';
import { File } from '@dxos/types';

import * as FilePlugin from '#meta';
import { FileOperation } from '#types';

await Harness.preload({ plugins: [ClientPlugin.make({}), FilePlugin.make()] });

const encode = (text: string) => new TextEncoder().encode(text);

const PDF = encode('%PDF-1.4\n%%EOF\n');

const transactions = (): Uint8Array => {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    book,
    XLSX.utils.aoa_to_sheet([
      ['Type', 'Amount'],
      ['DIVIDENT', 12.5],
      ['DIVIDENT', 7.25],
    ]),
    'Cash',
  );
  return new Uint8Array(XLSX.write(book, { type: 'array', bookType: 'xlsx' }));
};

describe('reading files', () => {
  test('reads a zip: whole, its listing, a spreadsheet entry as rows, a pdf entry as a file', async ({ expect }) => {
    const { harness, defaultSpace, add } = await setup();
    await using _harness = harness;
    const file = add('export.zip', 'application/zip', zipSync({ 'cash.xlsx': transactions(), 'README.pdf': PDF }));
    const invoke = <I, O>(op: Operation.Definition<I, O>, input: I) =>
      harness.runPromise(Operation.invoke(op, input, { spaceId: defaultSpace.id }));

    const whole = await invoke(FileOperation.Read, { file });
    expect(whole).toMatchObject({
      content: [
        { _tag: 'text' },
        { _tag: 'text', text: expect.stringContaining('DIVIDENT\t12.5') },
        { _tag: 'text', text: expect.stringContaining('README.pdf (pdf') },
        { _tag: 'file', mediaType: 'application/pdf', name: 'README.pdf' },
      ],
    });

    expect(await invoke(FileOperation.ListEntries, { file })).toEqual({
      entries: [
        { path: 'cash.xlsx', size: expect.any(Number), kind: 'table' },
        { path: 'README.pdf', size: PDF.byteLength, kind: 'pdf' },
      ],
    });

    expect(await invoke(FileOperation.ReadTable, { file, entry: 'cash.xlsx' })).toEqual({
      sheets: ['Cash'],
      sheet: 'Cash',
      header: ['Type', 'Amount'],
      rows: [
        ['DIVIDENT', 12.5],
        ['DIVIDENT', 7.25],
      ],
    });

    const pdf = await invoke(FileOperation.Read, { file, entry: 'README.pdf' });
    expect(pdf).toMatchObject({
      content: [{ _tag: 'file', mediaType: 'application/pdf', name: 'README.pdf' }],
    });
  });

  test('reads a csv upload as text with its rows, never as a file the model cannot be shown', async ({ expect }) => {
    const { harness, defaultSpace, add } = await setup();
    await using _harness = harness;
    const file = add('export.csv', 'text/csv', encode('Date,Amount\n2026-10-15,12.50\n'));

    const read = await harness.runPromise(Operation.invoke(FileOperation.Read, { file }, { spaceId: defaultSpace.id }));
    expect(read).toMatchObject({ content: [{ _tag: 'text' }] });
    expect(JSON.stringify(read)).toContain('2026-10-15\\t12.5');
  });

  test('reads a long text in parts: each states its range and the total, and the next offset', async ({ expect }) => {
    const { harness, defaultSpace, add } = await setup();
    await using _harness = harness;
    const records = Array.from({ length: 9_000 }, (_, index) => ({ index, memo: `checkpoint ${index} · café` }));
    const source = JSON.stringify(records);
    const file = add('reference.json', 'application/json', encode(source));
    const read = (input: { offset?: number; length?: number }) =>
      harness.runPromise(Operation.invoke(FileOperation.Read, { file, ...input }, { spaceId: defaultSpace.id }));

    const first = await read({});
    expect(first.range).toEqual({ offset: 0, length: 100_000, total: source.length });
    expect(first.content).toHaveLength(2);
    expect(first.content[1]).toMatchObject({
      _tag: 'text',
      text: expect.stringContaining(`characters 0-100000 of ${source.length}`),
    });
    expect(JSON.stringify(first.content[1])).toContain(`${FileOperation.Read.meta.key}\` and { file, offset: 100000 }`);

    let rebuilt = '';
    let offset = 0;
    while (offset < source.length) {
      const part = await read({ offset });
      const [block] = part.content;
      expect(part.range?.offset).toBe(offset);
      rebuilt += block._tag === 'text' ? block.text : '';
      offset += part.range?.length ?? source.length;
    }
    expect(JSON.parse(rebuilt)).toEqual(records);

    const window = await read({ offset: 10, length: 20 });
    expect(window.range).toEqual({ offset: 10, length: 20, total: source.length });
    expect(window.content[0]).toMatchObject({ _tag: 'text', text: source.slice(10, 30) });
  });

  test('a short text reads whole, with its size and no notice', async ({ expect }) => {
    const { harness, defaultSpace, add } = await setup();
    await using _harness = harness;
    const file = add('note.txt', 'text/plain', encode('hello'));
    const read = await harness.runPromise(Operation.invoke(FileOperation.Read, { file }, { spaceId: defaultSpace.id }));
    expect(read).toEqual({
      _tag: expect.any(String),
      content: [{ _tag: 'text', text: 'hello' }],
      range: { offset: 0, length: 5, total: 5 },
    });
  });
});

const setup = async () => {
  const harness = await Harness.createComposerTestApp({ plugins: [ClientPlugin.make({}), FilePlugin.make()] });
  const { defaultSpace } = await EffectEx.runAndForwardErrors(
    initializeIdentity(harness.get(ClientCapabilities.Client)),
  );
  await harness.waitForEvent(ClientEvents.SpacesAvailable);
  const add = (name: string, type: string, bytes: Uint8Array) => {
    const blob = defaultSpace.db.add(Blob.make({ type, size: bytes.byteLength, data: Blob.inlineData(bytes) }));
    return Ref.make(defaultSpace.db.add(File.make({ name, data: Ref.make(blob) })));
  };
  return { harness, defaultSpace, add };
};
