//
// Copyright 2026 DXOS.org
//

import { EID, type EntityId, type SpaceId } from '@dxos/keys';

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

export type PropertyKind = 'object' | 'array' | 'ref' | 'string' | 'number' | 'boolean' | 'null';

// Ids are joined by a character `encodeURIComponent` always escapes, so no key can forge a path; the tree joins rows by `+`, which it escapes too.
export const childId = (parentId: string, key: string) => `${parentId}/${encodeURIComponent(key)}`;

export const VALUE_CLASSES: Record<PropertyKind, string> = {
  object: 'text-fg-subtle',
  array: 'text-fg-subtle',
  ref: 'text-accent-text',
  string: 'text-green-text',
  number: 'text-sky-text',
  boolean: 'text-amber-text',
  null: 'text-fg-subtle',
};

export const toJson = (value: unknown): JsonValue => {
  try {
    return JSON.parse(JSON.stringify(value ?? null, elideBytes));
  } catch {
    return String(value);
  }
};

/**
 * Stands in for byte arrays: an inline blob's bytes would otherwise serialize to one key per byte
 * (up to `Blob.MAX_INLINE_SIZE`), and the tree would build a node for each.
 */
export const elideBytes = (_key: string, value: unknown): unknown =>
  value instanceof Uint8Array ? `<${value.length} bytes>` : value;

export const isRecord = (value: JsonValue): value is { [key: string]: JsonValue } =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** ECHO serializes a reference as `{ "/": uri }`, with its `target` inlined where that was not yet stored. */
const isRef = (value: JsonValue): boolean =>
  isRecord(value) &&
  typeof value['/'] === 'string' &&
  Object.keys(value).every((key) => key === '/' || key === 'target');

/** With a `spaceId`, a reference into another space has no id here: a copied space keeps its entity ids. */
export const getRefEntityId = (value: JsonValue, spaceId?: SpaceId): EntityId | undefined => {
  if (!isRef(value) || !isRecord(value) || typeof value['/'] !== 'string') {
    return undefined;
  }
  const eid = EID.tryParse(value['/']);
  const refSpaceId = eid && EID.getSpaceId(eid);
  return eid && (!spaceId || !refSpaceId || refSpaceId === spaceId) ? EID.getEntityId(eid) : undefined;
};

export const kindOf = (value: JsonValue): PropertyKind => {
  if (value === null) {
    return 'null';
  }
  if (Array.isArray(value)) {
    return 'array';
  }
  if (isRef(value)) {
    return 'ref';
  }
  switch (typeof value) {
    case 'string':
      return 'string';
    case 'number':
      return 'number';
    case 'boolean':
      return 'boolean';
    default:
      return 'object';
  }
};

/** The contents of a value; for a reference, of the target inlined in it, if any. */
export const entries = (value: JsonValue | undefined): [string, JsonValue][] => {
  if (Array.isArray(value)) {
    return value.map((child, index) => [String(index), child]);
  }
  if (value !== undefined && isRecord(value)) {
    return isRef(value) ? entries(value.target) : Object.entries(value);
  }
  return [];
};

/** A non-reference value on one line; a reference renders its target instead (see `RefValue`). */
export const preview = (kind: PropertyKind, value: JsonValue): string => {
  switch (kind) {
    case 'ref':
      return '';
    case 'array':
      return Array.isArray(value) ? `[${value.length}]` : '';
    case 'object':
      return isRecord(value) ? `{${Object.keys(value).length}}` : '';
    case 'string':
      return JSON.stringify(value);
    default:
      return String(value);
  }
};
