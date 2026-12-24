//
// Copyright 2026 DXOS.org
//

import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'vitest';

import {
  type BlockPart,
  type BlockValue,
  type Entry,
  type Row,
  decodeBlock,
  partSource,
  patchBlock,
  patchPart,
  printBlock,
} from './codec.ts';
import { SOFTWARE_DIALECT, keyedFields, parseDialectHeader, resolveBlockSchemas } from './dialects.ts';
import { type SourceBlock, parseSourceBlock, parseSourceBlocks, scanBlocks } from './source.ts';
import { type Change, applyChanges, offsetMap } from './text.ts';
import { type BlockSchema } from './types.ts';

const fence = (...lines: string[]) => ['```mdl', ...lines, '```'].join('\n');

const SPEC = [
  '---',
  'id: org.example.spec',
  'extends: [org.dxos.spec.software]',
  '---',
  '',
  fence(
    'op Create: Creates a thing',
    '  desc: Makes one thing and returns it; the caller owns',
    '    the result and must close it.',
    '  input:',
    '    name: string        # shown in the list',
    '    count?: number      # defaults to one',
    '  output: Thing',
    '  requires: [Database, Clock]',
  ),
  '',
  fence(
    'feat abcde: Retention',
    '  Feeds drop entries older than their retention.',
    '',
    '  req fghij: Entries older than the retention are dropped.',
    '  req kmnpq: The retention is per feed.',
  ),
  '',
].join('\n');

const schemasOf = (text: string) =>
  resolveBlockSchemas(text, { dialects: [...parseDialectHeader(text).extends, SOFTWARE_DIALECT] });

const blocksOf = (text: string, schemas: ReadonlyMap<string, BlockSchema>) =>
  parseSourceBlocks(text, { keyed: (kind) => keyedFields(schemas.get(kind)) });

/** The spec with one block edited through its value, and that block read back. */
/** A text's schemas and blocks, parsed once: the repository tests edit every block of a spec in turn. */
const parsed = new Map<string, { schemas: ReadonlyMap<string, BlockSchema>; blocks: readonly SourceBlock[] }>();
const parse = (text: string) => {
  let result = parsed.get(text);
  if (!result) {
    const schemas = schemasOf(text);
    result = { schemas, blocks: blocksOf(text, schemas) };
    parsed.set(text, result);
  }
  return result;
};

/**
 * The edited block read back from its own fence, which must still hold just that block; a whole-spec
 * re-parse per edit is quadratic.
 */
const reparse = (
  out: string,
  block: SourceBlock,
  changes: readonly Change[],
  schemas: ReadonlyMap<string, BlockSchema>,
) => {
  if (changes.some((change) => change.from < block.fence.from || change.to > block.fence.to)) {
    throw new Error('an edit reaches outside its block');
  }
  const delta = changes.reduce((sum, change) => sum + change.insert.length - (change.to - change.from), 0);
  const fence = { from: block.fence.from, to: block.fence.to + delta };
  const ranges = scanBlocks(out.slice(fence.from, fence.to));
  if (ranges.length !== 1) {
    throw new Error(`an edit leaves ${ranges.length} blocks in its fence`);
  }
  const [range] = ranges;
  const shift = (r: { from: number; to: number }) => ({ from: r.from + fence.from, to: r.to + fence.from });
  return {
    fence,
    block: parseSourceBlock(
      out,
      { ...shift(range), fence: shift(range.fence) },
      { keyed: (kind) => keyedFields(schemas.get(kind)) },
    ),
  };
};

const edit = (text: string, index: number, change: (value: BlockValue) => BlockValue) => {
  const { schemas, blocks } = parse(text);
  const block = blocks[index];
  const schema = schemas.get(block.kind)!;
  const next = change(decodeBlock(text, block, schema));
  const changes = patchBlock(text, block, schema, next);
  const out = applyChanges(text, changes);
  const { fence, block: reread } = reparse(out, block, changes, schemas);
  // Lines outside the fence are unchanged, so the touched lines are those of the fence alone.
  const lines = touched(text.slice(block.fence.from, block.fence.to), out.slice(fence.from, fence.to));
  return { out, next, reread: decodeBlock(out, reread, schema), lines };
};

/** Lines of `after` that are not in `before`, as a multiset difference: what an edit touched. */
const touched = (before: string, after: string) => {
  const pool = new Map<string, number>();
  before.split('\n').forEach((line) => pool.set(line, (pool.get(line) ?? 0) + 1));
  return after.split('\n').filter((line) => {
    const count = pool.get(line) ?? 0;
    pool.set(line, count - 1);
    return count <= 0;
  });
};

describe('decodeBlock', () => {
  test('reads prose, rows, lists, entries and the inline prose of a kind that takes it', ({ expect }) => {
    const schemas = schemasOf(SPEC);
    const [op, feat] = blocksOf(SPEC, schemas);
    expect(decodeBlock(SPEC, op, schemas.get('op')!)).toMatchObject({
      title: 'Creates a thing',
      fields: {
        desc: 'Makes one thing and returns it; the caller owns the result and must close it.',
        input: [
          { name: 'name', optional: false, value: 'string', note: 'shown in the list' },
          { name: 'count', optional: true, value: 'number', note: 'defaults to one' },
        ],
        output: 'Thing',
        requires: ['Database', 'Clock'],
      },
      raw: [],
    });
    expect(decodeBlock(SPEC, feat, schemas.get('feat')!)).toMatchObject({
      title: 'Retention',
      prose: 'Feeds drop entries older than their retention.',
      fields: {
        req: [
          { key: 'fghij', text: 'Entries older than the retention are dropped.' },
          { key: 'kmnpq', text: 'The retention is per feed.' },
        ],
      },
    });
  });
});

describe('patchBlock', () => {
  test('an unchanged value changes nothing', ({ expect }) => {
    const schemas = schemasOf(SPEC);
    for (const block of blocksOf(SPEC, schemas)) {
      const schema = schemas.get(block.kind)!;
      expect(patchBlock(SPEC, block, schema, decodeBlock(SPEC, block, schema))).toEqual([]);
    }
  });

  test('a changed row keeps its note in its column', ({ expect }) => {
    const { out } = edit(SPEC, 0, (value) => ({
      ...value,
      fields: {
        ...value.fields,
        input: (value.fields.input as Row[]).map((row, index) => (index === 0 ? { ...row, value: 'Name' } : row)),
      },
    }));
    expect(touched(SPEC, out)).toEqual(['    name: Name          # shown in the list']);
  });

  test('a note is edited and cleared in its column, and a new row lines its note up', ({ expect }) => {
    const { out, reread } = edit(SPEC, 0, (value) => {
      const [name, count] = value.fields.input as Row[];
      return {
        ...value,
        fields: {
          ...value.fields,
          input: [
            { ...name, note: 'shown first' },
            { ...count, note: undefined },
            { name: 'tag', optional: true, value: 'string', note: 'free text' },
          ],
        },
      };
    });
    expect(touched(SPEC, out)).toEqual([
      '    name: string        # shown first',
      '    count?: number',
      '    tag?: string        # free text',
    ]);
    expect((reread.fields.input as Row[]).map(({ note }) => note)).toEqual(['shown first', undefined, 'free text']);
  });

  test('added prose fills the last line before a new one starts', ({ expect }) => {
    const { out, next, reread } = edit(SPEC, 0, (value) => ({
      ...value,
      fields: { ...value.fields, desc: `${value.fields.desc} Twice.` },
    }));
    expect(reread.fields.desc).toBe(next.fields.desc);
    expect(touched(SPEC, out)).toEqual(['    the result and must close it. Twice.']);
  });

  test('a field the block lacks is inserted in schema order', ({ expect }) => {
    const { out } = edit(SPEC, 0, (value) => ({ ...value, fields: { ...value.fields, key: 'org.example.create' } }));
    expect(out).toContain('op Create: Creates a thing\n  key: org.example.create\n  desc:');
  });

  test('an emptied optional field is removed', ({ expect }) => {
    const { out } = edit(SPEC, 0, (value) => ({ ...value, fields: { ...value.fields, requires: [] } }));
    expect(out).not.toContain('requires');
    expect(out).toContain('  output: Thing\n```');
  });

  test('a flow list keeps its brackets', ({ expect }) => {
    const { out } = edit(SPEC, 0, (value) => ({
      ...value,
      fields: { ...value.fields, requires: [...(value.fields.requires as string[]), 'Log'] },
    }));
    expect(touched(SPEC, out)).toEqual(['  requires: [Database, Clock, Log]']);
  });

  test('a chain keeps its arrows', ({ expect }) => {
    const text = [
      '---',
      'extends: [org.dxos.spec.app]',
      '---',
      '',
      fence('deck Mail', '  chain: Box > Message'),
      '',
    ].join('\n');
    const { out, reread } = edit(text, 0, (value) => ({
      ...value,
      fields: { ...value.fields, chain: [...(value.fields.chain as string[]), 'Attachment'] },
    }));
    expect(touched(text, out)).toEqual(['  chain: Box > Message > Attachment']);
    expect(reread.fields.chain).toEqual(['Box', 'Message', 'Attachment']);
    // Down to one level and back, the field still writes arrows.
    const one = edit(text, 0, (value) => ({ ...value, fields: { ...value.fields, chain: ['Box'] } })).out;
    const two = edit(one, 0, (value) => ({ ...value, fields: { ...value.fields, chain: ['Box', 'Message'] } })).out;
    expect(two).toEqual(text);
  });

  test('a list of mappings is raw text, so an edit cannot fold an item onto one line', ({ expect }) => {
    const text = [
      '---',
      'extends: [org.dxos.spec.qa]',
      '---',
      '',
      fence(
        'test QA-1: Sort',
        '  steps:',
        '    - name: Receive',
        '      do: Send a message.',
        '      expect: it is sorted',
      ),
      '',
    ].join('\n');
    const schemas = schemasOf(text);
    const [block] = blocksOf(text, schemas);
    const value = decodeBlock(text, block, schemas.get('test')!);
    expect(value.raw).toContain('steps');
    expect(value.fields.steps).toContain('do: Send a message.');
  });

  test('entries are edited, added, removed and reordered by key', ({ expect }) => {
    const entries = (value: BlockValue) => value.fields.req as Entry[];
    const reordered = edit(SPEC, 1, (value) => ({
      ...value,
      fields: { ...value.fields, req: [...entries(value)].reverse() },
    }));
    expect(reordered.reread.fields.req).toEqual(reordered.next.fields.req);
    expect(reordered.out).toContain('  req kmnpq: The retention is per feed.\n  req fghij:');

    const added = edit(SPEC, 1, (value) => ({
      ...value,
      fields: {
        ...value.fields,
        req: [...entries(value).slice(1), { key: 'rstuv', text: 'Retention is a duration.' }],
      },
    }));
    expect(added.reread.fields.req).toEqual(added.next.fields.req);
    expect(added.out).not.toContain('fghij');
  });

  test('the title and inline prose are rewritten in place', ({ expect }) => {
    const { out } = edit(SPEC, 1, (value) => ({
      ...value,
      title: 'Feed retention',
      prose: 'Feeds forget old entries.',
    }));
    expect(touched(SPEC, out)).toEqual(['feat abcde: Feed retention', '  Feeds forget old entries.']);
  });
});

describe('printBlock', () => {
  test('writes a block that decodes to the value it states', ({ expect }) => {
    const schema = schemasOf(SPEC).get('feat')!;
    const value: BlockValue = {
      title: 'Sorted inbox',
      prose: 'Mail lands in the folder its sender suggests.',
      fields: { status: 'planned', req: [{ key: 'm3pza', text: 'A known sender goes to its folder.' }] },
      raw: [],
    };
    const text = printBlock(schema, 'k7q2x', value);
    expect(text.split('\n').slice(0, 3)).toEqual([
      '```mdl',
      'feat k7q2x: Sorted inbox',
      '  Mail lands in the folder its sender suggests.',
    ]);
    const [block] = blocksOf(text, schemasOf(SPEC));
    expect(decodeBlock(text, block, schema)).toMatchObject({
      title: value.title,
      prose: value.prose,
      fields: value.fields,
    });
  });
});

//
// Every block of every spec in the repository: an unchanged value is a no-op, and an edit reads back
// as made while touching only its own lines.
//

const root = execSync('git rev-parse --show-toplevel', { encoding: 'utf8' }).trim();
const corpus = execSync("git ls-files '*.mdl'", { cwd: root, encoding: 'utf8' })
  .trim()
  .split('\n')
  .map((path) => ({ path, text: readFileSync(join(root, path), 'utf8') }));

const eachBlock = (
  visit: (
    text: string,
    block: SourceBlock,
    schema: BlockSchema,
    index: number,
    schemas: ReadonlyMap<string, BlockSchema>,
  ) => void,
) => {
  for (const { text } of corpus) {
    const { schemas, blocks } = parse(text);
    blocks.forEach((block, index) => {
      const schema = schemas.get(block.kind);
      if (schema) {
        visit(text, block, schema, index, schemas);
      }
    });
  }
};

// The corpus grows with the repository's specs, so a sweep outlasts the default timeout on a slow runner.
describe('patchBlock over the repository', { timeout: 60_000 }, () => {
  test('an unchanged value changes nothing', ({ expect }) => {
    let blocks = 0;
    const failures: string[] = [];
    eachBlock((text, block, schema) => {
      blocks++;
      if (patchBlock(text, block, schema, decodeBlock(text, block, schema)).length > 0) {
        failures.push(text.slice(block.from, block.to));
      }
    });
    expect(blocks).toBeGreaterThan(4_000);
    expect(failures.slice(0, 3)).toEqual([]);
  });

  test('a prose edit reads back and touches only its own lines', ({ expect }) => {
    let edits = 0;
    const failures: string[] = [];
    eachBlock((text, block, schema, index) => {
      const value = decodeBlock(text, block, schema);
      const name = schema.fields.find(
        (field) => field.type.kind === 'prose' && !value.raw.includes(field.name) && value.fields[field.name],
      )?.name;
      if (!name) {
        return;
      }
      edits++;
      const { next, reread, lines } = edit(text, index, (current) => ({
        ...current,
        fields: { ...current.fields, [name]: `${current.fields[name]} Edited in the form.` },
      }));
      if (reread.fields[name] !== next.fields[name] || lines.length > 3) {
        failures.push(`${name}: ${text.slice(block.from, block.to)}\n---\n${lines.join('\n')}`);
      }
    });
    expect(edits).toBeGreaterThan(2_000);
    expect(failures.slice(0, 3)).toEqual([]);
  });

  test('a row edit and an appended row touch one line each', ({ expect }) => {
    let edits = 0;
    const failures: string[] = [];
    eachBlock((text, block, schema, index) => {
      const value = decodeBlock(text, block, schema);
      const name = schema.fields.find(
        (field) =>
          field.type.kind === 'map' && !value.raw.includes(field.name) && (value.fields[field.name] as Row[])?.length,
      )?.name;
      if (!name) {
        return;
      }
      edits++;
      for (const change of [
        (rows: Row[]) => rows.map((row, i) => (i === 0 && row.value ? { ...row, value: `${row.value} | null` } : row)),
        (rows: Row[]) => [...rows, { name: 'added', optional: true, value: 'string' }],
      ]) {
        const { next, reread, lines } = edit(text, index, (current) => ({
          ...current,
          fields: { ...current.fields, [name]: change(current.fields[name] as Row[]) },
        }));
        if (JSON.stringify(reread.fields[name]) !== JSON.stringify(next.fields[name]) || lines.length > 1) {
          failures.push(`${name}: ${text.slice(block.from, block.to)}\n---\n${lines.join('\n')}`);
        }
      }
    });
    expect(edits).toBeGreaterThan(1_000);
    expect(failures.slice(0, 3)).toEqual([]);
  });

  test('an entry edit reads back and touches only its own lines', ({ expect }) => {
    let edits = 0;
    const failures: string[] = [];
    eachBlock((text, block, schema, index) => {
      const value = decodeBlock(text, block, schema);
      const name = schema.fields.find(
        (field) => field.type.kind === 'keyed' && (value.fields[field.name] as Entry[])?.length,
      )?.name;
      if (!name) {
        return;
      }
      edits++;
      const { next, reread, lines } = edit(text, index, (current) => ({
        ...current,
        fields: {
          ...current.fields,
          [name]: (current.fields[name] as Entry[]).map((entry, i) =>
            i === 0 ? { ...entry, text: `${entry.text} Edited.` } : entry,
          ),
        },
      }));
      if (JSON.stringify(reread.fields[name]) !== JSON.stringify(next.fields[name]) || lines.length > 3) {
        failures.push(`${name}: ${text.slice(block.from, block.to)}\n---\n${lines.join('\n')}`);
      }
    });
    expect(edits).toBeGreaterThan(500);
    expect(failures.slice(0, 3)).toEqual([]);
  });

  test('a part maps onto its source and an edit through it reads back', ({ expect }) => {
    let parts = 0;
    const failures: string[] = [];
    eachBlock((text, block, schema, _index, schemas) => {
      // A fence holding several blocks, against the one-block rule, reads its later headers as prose.
      if (block.indent === 0) {
        return;
      }
      const value = decodeBlock(text, block, schema);
      const candidates: BlockPart[] = [
        { part: 'title' },
        ...(schema.inlineProse ? [{ part: 'prose' } as const] : []),
        ...schema.fields.flatMap((field): BlockPart[] =>
          value.raw.includes(field.name)
            ? []
            : field.type.kind === 'prose'
              ? [{ part: 'field', name: field.name }]
              : field.type.kind === 'keyed'
                ? ((value.fields[field.name] ?? []) as Entry[]).map(({ key }) => ({
                    part: 'field',
                    name: field.name,
                    key,
                  }))
                : [],
        ),
      ];
      for (const part of candidates) {
        const source = partSource(text, block, schema, part);
        if (!source.value) {
          continue;
        }
        parts++;
        const map = offsetMap(source.value, text.slice(source.from, source.to), source.from);
        // Offsets count UTF-16 units, so an emoji is compared as its two surrogates.
        const misplaced = source.value
          .split('')
          .findIndex((char, i) => /\S/.test(char) && text[map.toSource(i)] !== char);
        const next = `${source.value} Edited.`;
        const changes = patchPart(text, block, schema, part, next);
        const out = applyChanges(text, changes);
        const reread = partSource(out, reparse(out, block, changes, schemas).block, schema, part);
        if (misplaced !== -1 || reread.value !== next) {
          failures.push(`${JSON.stringify(part)}: ${text.slice(block.from, block.to)}`);
        }
      }
    });
    expect(parts).toBeGreaterThan(5_000);
    expect(failures.slice(0, 3)).toEqual([]);
  });
});
