//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Data from 'effect/Data';
import * as Effect from 'effect/Effect';
import * as Predicate from 'effect/Predicate';

import { DXN, EID, type SpaceId } from '@dxos/keys';
import { encodeUint8ArrayToJson } from '@dxos/util';

import * as Mount from './Mount.ts';
import * as RowId from './RowId.ts';

export type SqlRow = Record<string, unknown>;

export type EchoJson = Record<string, unknown> & {
  'id': string;
  /** The first key is the row's own: the mount, and its `RowId.foreignId`. */
  '@meta': { keys: [{ source: string; id: string }] };
};

export type RowVersion = { kind: 'row'; mount: string; version: string };

/** Raised for a row that holds a key with no spelling in an address. */
export class UnaddressableRowError extends Data.TaggedError('UnaddressableRowError')<{ message: string }> {}

type RefMapping = Extract<Mount.FieldMapping, { kind: 'ref' }>;

/** `mounts` is where the mapping a ref targets is found; with `spaceId`, their space, refs are `echo-fk` addresses. */
export type ToJsonOptions = { mounts: readonly Mount.Mount[]; spaceId?: SpaceId };

/** The key of `row`, preferring the `__key<n>` alias a query selects to keep an id column exact. */
export const keyOf = (mapping: Mount.TypeMapping, row: SqlRow): RowId.RowKey =>
  mapping.id.columns.map((column, index) => {
    const alias = `__key${index}`;
    return toKeyValue(mapping, column, alias in row ? row[alias] : row[column]);
  });

/** The ECHO JSON of one row; a null column is left out. */
export const toEchoJson = (
  mount: Mount.Mount,
  mapping: Mount.TypeMapping,
  row: SqlRow,
  options: ToJsonOptions,
): Effect.Effect<EchoJson, UnaddressableRowError> =>
  Effect.gen(function* () {
    if (!isAddressable(mount, mapping, row, options)) {
      return yield* new UnaddressableRowError({ message: `Key in ${mapping.table} has half of a surrogate pair` });
    }
    const key = keyOf(mapping, row);
    const json: EchoJson = {
      'id': yield* RowId.encode(mount, mapping, key),
      '@type': DXN.make(mapping.typename, mapping.version),
      '@meta': { keys: [{ source: mount.name, id: RowId.foreignId(mapping, key) }] },
    };

    const arrays = new Set<unknown[]>();
    for (const field of mapping.fields) {
      const value =
        field.kind === 'ref'
          ? yield* readRef([mount, ...options.mounts], field, row, options.spaceId)
          : readValue(field, row);
      if (value !== undefined) {
        setPath(json, field.field, value, arrays);
      }
    }

    // A null column leaves a hole, which would serialize as `null`.
    for (const array of arrays) {
      array.splice(0, array.length, ...array.filter(() => true));
    }

    return json;
  });

/** Whether every address the object of `row` holds can be written: its own and, with a space, those of its refs. */
export const isAddressable = (
  mount: Mount.Mount,
  mapping: Mount.TypeMapping,
  row: SqlRow,
  { mounts, spaceId }: ToJsonOptions,
): boolean =>
  RowId.isAddressable(keyOf(mapping, row)) &&
  (spaceId === undefined ||
    mapping.fields.every(
      (field) =>
        field.kind !== 'ref' ||
        refTargetsOf([mount, ...mounts], field, row).every(({ key }) => RowId.isAddressable(key)),
    ));

/** The rows that a ref field of `row` names, which may not exist; `mounts` starts with the mount of `row`. */
export const refTargetsOf = (mounts: readonly Mount.Mount[], field: RefMapping, row: SqlRow): RowId.Decoded[] => {
  const [column] = field.columns;
  const value = row[column];
  if (value === null || value === undefined) {
    return [];
  }
  const target = Mount.findRefTarget(mounts, field.target);
  // One column cannot name a row keyed by several, so the ref would dangle.
  if (target?.mapping.id.columns.length !== 1) {
    return [];
  }
  // A relation's column may hold the one key of a foreign key, where a ref to many holds a list.
  if (field.many && !Array.isArray(value) && field.field !== Mount.RELATION_FIELD) {
    throw new Error(`Invalid keys in ${column}: ${String(value)}`);
  }
  const values: unknown[] = field.many && Array.isArray(value) ? value : [value];
  return values
    .filter((item) => item !== null && item !== undefined)
    .map((item) => ({ ...target, key: [toKeyValue(target.mapping, column, item)] }));
};

/** `value` without the prefix the mapping strips from a key; unchanged when it does not start with it. */
export const stripKey = (mapping: Mount.TypeMapping, value: unknown): unknown => {
  const { strip } = mapping.id;
  return strip !== undefined && typeof value === 'string' && value.startsWith(strip)
    ? value.slice(strip.length)
    : value;
};

/** The row's version; empty when the type has no version column, or the row holds null in it. */
export const versionOf = (mount: Mount.Mount, mapping: Mount.TypeMapping, row: SqlRow): RowVersion => ({
  kind: 'row',
  mount: mount.name,
  version: mapping.rowVersion?.kind === 'column' ? String(row[mapping.rowVersion.column] ?? '') : '',
});

const toKeyValue = (mapping: Mount.TypeMapping, column: string, raw: unknown): string | bigint => {
  const value = stripKey(mapping, raw);
  if (value !== null && value !== undefined) {
    if (mapping.id.kind !== 'integer') {
      return String(value);
    }
    // A number past 2^53 is already rounded, so it would name another row.
    if (typeof value === 'bigint' || typeof value === 'string' || Number.isSafeInteger(value)) {
      return BigInt(String(value));
    }
  }
  throw new Error(`Invalid key in ${mapping.table}.${column}: ${String(value)}`);
};

const readRef = (
  mounts: readonly Mount.Mount[],
  field: RefMapping,
  row: SqlRow,
  spaceId: SpaceId | undefined,
): Effect.Effect<{ '/': string } | { '/': string }[] | undefined> =>
  Effect.gen(function* () {
    const refs = yield* Effect.forEach(refTargetsOf(mounts, field, row), ({ mount, mapping, key }) =>
      // Encoded with a space too, since it dies on a key no row of the target can have.
      Effect.map(RowId.encode(mount, mapping, key), (entityId) => ({
        '/': spaceId ? RowId.address(spaceId, mount, mapping, key) : EID.make({ entityId }),
      })),
    );
    if (!field.many) {
      return refs[0];
    }
    return refs.length > 0 ? refs : undefined;
  });

/** The value `row` shows in a field that is no ref; undefined when it shows none, and throws for one it cannot read. */
export const readValue = (field: Exclude<Mount.FieldMapping, { kind: 'ref' }>, row: SqlRow): unknown => {
  switch (field.kind) {
    case 'column': {
      const value = row[field.column];
      return value === null || value === undefined ? undefined : decode(field.codec, value);
    }
    case 'concat': {
      const parts = field.columns.map((column) => row[column]).filter((part) => part !== null && part !== undefined);
      return parts.length > 0 ? parts.join(field.separator) : undefined;
    }
    case 'enum': {
      const code = row[field.column];
      return code === null || code === undefined ? undefined : field.values[Number(code)];
    }
    case 'const':
      // `setPath` may write into it.
      return copyJson(field.value);
  }
};

const copyJson = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map(copyJson);
  }
  return Predicate.isObject(value)
    ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, copyJson(item)]))
    : value;
};

const decode = (codec: Mount.Codec | undefined, value: unknown): unknown => {
  switch (codec) {
    case 'string':
      return toText(value);
    case 'number':
      return toNumber(value);
    case 'boolean':
      return toBoolean(value);
    case 'json':
      // Some drivers parse JSON columns themselves.
      return typeof value === 'string' ? (JSON.parse(value) ?? undefined) : value;
    case 'inverted-index':
      return toTextOfIndex(typeof value === 'string' ? JSON.parse(value) : value);
    case 'unix-ms':
      return toTime(value, 1);
    case 'unix-s':
      return toTime(value, 1000);
    case 'iso-date':
    case 'bytes':
    case undefined:
      // Drivers hand back types JSON has no form for.
      if (value instanceof Date) {
        return value.toISOString();
      }
      if (value instanceof Uint8Array) {
        return encodeUint8ArrayToJson(value);
      }
      return typeof value === 'bigint' ? Number(value) : value;
  }
};

/** The words of an inverted index in the order of their positions; undefined for a value that is no such index. */
const toTextOfIndex = (index: unknown): string | undefined => {
  if (!Predicate.isObject(index)) {
    return undefined;
  }
  const words: string[] = [];
  for (const [word, positions] of Object.entries(index)) {
    for (const position of Array.isArray(positions) ? positions : []) {
      if (Number.isSafeInteger(position) && position >= 0 && position < MAX_INDEX_WORDS) {
        words[position] = word;
      }
    }
  }
  // A position no word has leaves a hole, which `join` would show as a second space.
  return words.filter((word) => word !== undefined).join(' ') || undefined;
};

/** The longest text an inverted index is read as, so that one position cannot ask for a huge array. */
const MAX_INDEX_WORDS = 100_000;

export type OpaqueCodec = 'json' | 'bytes' | 'inverted-index';

/** Whether a codec shows a value that no source compares or orders as ECHO would. */
export const isOpaque = (codec: Mount.Codec | undefined): codec is OpaqueCodec =>
  codec === 'json' || codec === 'bytes' || codec === 'inverted-index';

/** The codecs with a grammar: a stored value outside it is absent, here and in the SQL of `sqlite/compile.ts` alike. */
export const GRAMMAR_CODECS: ReadonlySet<Mount.Codec | undefined> = new Set<Mount.Codec | undefined>([
  'string',
  'number',
  'boolean',
  'unix-ms',
  'unix-s',
]);

/** The most digits of a decimal that a double always holds, so that every reader gets the same one. */
export const MAX_DECIMAL_DIGITS = 15;

/** The digits of the largest integer SQL can cast, 2^63. */
export const MAX_INTEGER_DIGITS = '9223372036854775808';

/** The smallest fraction that SQL writes without an exponent. */
export const MIN_TEXT_FRACTION = 0.0001;

/** The first and last millisecond of the years 0 to 9999, outside which times do not sort as their text does. */
export const TIME_RANGE = { min: -62_167_219_200_000, max: 253_402_300_799_999 } as const;

/** Text as it is, an integer in digits, and a fraction of at most 15 digits; no text with a zero byte, where some drivers cut it. */
const toText = (value: unknown): string | undefined => {
  switch (typeof value) {
    case 'string':
      return value.includes('\0') ? undefined : value;
    case 'bigint':
    case 'boolean':
      return String(value);
    case 'number': {
      const isShort =
        Math.abs(value) >= MIN_TEXT_FRACTION &&
        Math.abs(value) <= Number.MAX_SAFE_INTEGER &&
        Number(value.toPrecision(MAX_DECIMAL_DIGITS)) === value;
      return Number.isSafeInteger(value) || isShort ? String(value) : undefined;
    }
    default:
      return undefined;
  }
};

/** A finite number, or text that is a plain decimal: a sign, digits and a fraction, with no exponent and no space. */
const toNumber = (value: unknown): number | undefined => {
  switch (typeof value) {
    case 'bigint':
      return Number(value);
    case 'number':
      return Number.isFinite(value) ? withoutNegativeZero(value) : undefined;
    case 'string': {
      const [, whole, fraction] = /^[+-]?([0-9]+)(?:\.([0-9]+))?$/.exec(value) ?? [];
      if (whole === undefined) {
        return undefined;
      }
      const isExact =
        fraction !== undefined
          ? whole.length + fraction.length <= MAX_DECIMAL_DIGITS
          : whole.length < MAX_INTEGER_DIGITS.length ||
            (whole.length === MAX_INTEGER_DIGITS.length && whole <= MAX_INTEGER_DIGITS);
      return isExact ? withoutNegativeZero(Number(value)) : undefined;
    }
    default:
      return undefined;
  }
};

/** JSON has no negative zero. */
const withoutNegativeZero = (value: number): number => (value === 0 ? 0 : value);

/** The text `true` or `false`, or whether a number is not zero. */
const toBoolean = (value: unknown): boolean | undefined => {
  if (typeof value === 'boolean') {
    return value;
  }
  if (value === 'true' || value === 'false') {
    return value === 'true';
  }
  const number = toNumber(value);
  return number === undefined ? undefined : number !== 0;
};

/** The time a number of units names, cut to a millisecond. */
const toTime = (value: unknown, unit: number): string | undefined => {
  const time = (toNumber(value) ?? Number.NaN) * unit;
  return time >= TIME_RANGE.min && time <= TIME_RANGE.max ? new Date(time).toISOString() : undefined;
};

/** The own property `key` of `record`; an inherited one belongs to a prototype every object shares. */
export const getOwn = (record: Record<PropertyKey, unknown>, key: string): unknown =>
  Object.hasOwn(record, key) ? record[key] : undefined;

/**
 * Writes `value` at a `.`-separated path, where a numeric segment indexes an array; collects the arrays written.
 * A path that names a prototype is ignored, as a mount need not have passed `Mount.validate`.
 */
const setPath = (target: Record<PropertyKey, unknown>, path: string, value: unknown, arrays: Set<unknown[]>): void => {
  const assignAt = (node: unknown, [head, ...rest]: readonly string[]): unknown => {
    if (head === undefined) {
      return value;
    }
    const isIndex = /^\d+$/.test(head) && Number(head) <= Mount.MAX_ARRAY_INDEX;
    if (Array.isArray(node) && !isIndex) {
      // Any other segment would be read by `Number` as an index of any size.
      return node;
    }
    if (Array.isArray(node) || (node === undefined && isIndex)) {
      const array: unknown[] = Array.isArray(node) ? node : [];
      array[Number(head)] = assignAt(array[Number(head)], rest);
      arrays.add(array);
      return array;
    }

    const record = Predicate.isObject(node) ? node : {};
    record[head] = assignAt(getOwn(record, head), rest);
    return record;
  };

  const [head, ...rest] = path.split('.');
  if ([head, ...rest].some((segment) => Mount.PROTOTYPE_SEGMENTS.has(segment))) {
    return;
  }
  target[head] = assignAt(getOwn(target, head), rest);
};
