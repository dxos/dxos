//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';

import { EFK, EntityId, type SpaceId } from '@dxos/keys';

import type * as Mount from './Mount.ts';

/** One value per id column; an integer column is a bigint. */
export type RowKey = readonly (string | bigint)[];

export type Decoded = { mount: Mount.Mount; mapping: Mount.TypeMapping; key: RowKey };

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const ID_LENGTH = 26;

/** The table's part of an integer id: 32-bit FNV-1a over the UTF-16 code units of the name. */
export const tableTag = (table: string): number => {
  let hash = 0x811c9dc5;
  for (let index = 0; index < table.length; index++) {
    hash = Math.imul(hash ^ table.charCodeAt(index), 0x01000193);
  }
  return hash >>> 0;
};

/** The object id of the row with `key`; dies when the key does not fit the mapping's id strategy. */
export const encode = (mount: Mount.Mount, mapping: Mount.TypeMapping, key: RowKey): Effect.Effect<EntityId> => {
  switch (mapping.id.kind) {
    case 'integer': {
      const [value] = key;
      // Truncating to 64 bits would give the id of another row.
      if (typeof value !== 'bigint' || BigInt.asIntN(64, value) !== value) {
        return Effect.die(new Error(`Integer id of ${mapping.table} is not a signed 64-bit integer: ${String(value)}`));
      }
      // The top 16 bits stay zero, which no ULID timestamped after 1970 has.
      return Effect.succeed(
        toEntityId((BigInt(mount.tag) << 96n) | (BigInt(tableTag(mapping.table)) << 64n) | BigInt.asUintN(64, value)),
      );
    }
    case 'hash': {
      // JSON keeps the parts apart, where a delimiter could be part of a key.
      const input = JSON.stringify([mount.name, mapping.table, ...key.map(String)]);
      return Effect.promise(() => crypto.subtle.digest('SHA-256', new TextEncoder().encode(input))).pipe(
        Effect.map((digest) =>
          toEntityId(new Uint8Array(digest, 0, 16).reduce((bits, byte) => (bits << 8n) | BigInt(byte), 0n)),
        ),
      );
    }
    case 'column': {
      const value = String(key[0]);
      return EntityId.isValid(value)
        ? Effect.succeed(value)
        : Effect.die(new Error(`Column id of ${mapping.table} is not an EntityId: ${value}`));
    }
  }
};

/** Reverses an `integer` id with no lookup; undefined when the tags match no table of these mounts. */
export const decodeInteger = (mounts: readonly Mount.Mount[], id: string): Decoded | undefined => {
  if (!EntityId.isValid(id)) {
    return undefined;
  }

  const bits = Array.from(id.toUpperCase()).reduce((acc, char) => (acc << 5n) | BigInt(ALPHABET.indexOf(char)), 0n);
  if (bits >> 112n !== 0n) {
    return undefined;
  }

  const mountTag = Number(bits >> 96n);
  const rowTableTag = Number(BigInt.asUintN(32, bits >> 64n));
  for (const mount of mounts) {
    if (mount.tag !== mountTag) {
      continue;
    }
    const mapping = mount.types.find((type) => type.id.kind === 'integer' && tableTag(type.table) === rowTableTag);
    if (mapping) {
      return { mount, mapping, key: [BigInt.asIntN(64, bits)] };
    }
  }
  return undefined;
};

/** The mount's own id for a row [F-3.7]: `<table>/<key>`, key values joined by `,`, each part by `EFK.encodeId`. */
export const foreignId = (mapping: Mount.TypeMapping, key: RowKey): string =>
  `${EFK.encodeId(mapping.table)}/${key.map((value) => EFK.encodeId(String(value))).join(',')}`;

/** Whether `foreignId` takes a key: UTF-8, and so a URI, has no form for half of a surrogate pair. */
export const isAddressable = (key: RowKey): boolean => !key.some((value) => /\p{Surrogate}/u.test(String(value)));

/** The row of `mount` an id names; undefined for a table the mount lacks or a key `foreignId` would not write. */
export const decodeForeignId = (mount: Mount.Mount, id: string): Decoded | undefined => {
  const separator = id.indexOf('/');
  if (separator < 0) {
    return undefined;
  }
  const table = decodePart(id.slice(0, separator));
  const mapping = mount.types.find((type) => type.table === table);
  const parts = id.slice(separator + 1).split(',');
  if (!mapping || parts.length !== mapping.id.columns.length) {
    return undefined;
  }
  const key = parts.flatMap((part) => readKeyValue(mapping, part) ?? []);
  return key.length === parts.length ? { mount, mapping, key } : undefined;
};

/** The address of a row in a space [F-3.6]. */
export const address = (spaceId: SpaceId, mount: Mount.Mount, mapping: Mount.TypeMapping, key: RowKey): EFK.EFK =>
  EFK.make({ spaceId, mount: mount.name, id: foreignId(mapping, key) });

/** The row an address names; undefined for another space, a mount of another name, or an id it did not issue. */
export const decodeAddress = (mounts: readonly Mount.Mount[], spaceId: SpaceId, uri: string): Decoded | undefined => {
  const parsed = EFK.tryParse(uri);
  if (parsed === undefined || EFK.getSpaceId(parsed) !== spaceId) {
    return undefined;
  }
  const mount = mounts.find((candidate) => candidate.name === EFK.getMount(parsed));
  return mount && decodeForeignId(mount, EFK.getId(parsed));
};

/** The text a part encodes; undefined for any spelling `EFK.encodeId` does not write. */
const decodePart = (part: string): string | undefined => {
  try {
    const text = decodeURIComponent(part);
    return EFK.encodeId(text) === part ? text : undefined;
  } catch {
    // Bytes that are not UTF-8, or a lone surrogate.
    return undefined;
  }
};

/** A key value as `Row.keyOf` gives it; undefined for one no row of the mapping can have. */
const readKeyValue = (mapping: Mount.TypeMapping, part: string): string | bigint | undefined => {
  const text = decodePart(part);
  if (text === undefined) {
    return undefined;
  }
  switch (mapping.id.kind) {
    case 'integer': {
      // `BigInt` also reads spellings such as `012`, `-0` and the empty text.
      const value = /^-?[0-9]+$/.test(text) ? BigInt(text) : undefined;
      return value !== undefined && String(value) === text && BigInt.asIntN(64, value) === value ? value : undefined;
    }
    case 'hash':
      return text;
    case 'column':
      // `encode` dies on any other.
      return EntityId.isValid(text) ? text : undefined;
  }
};

/** Crockford base-32, most significant character first. */
const toEntityId = (bits: bigint): EntityId =>
  EntityId.make(
    Array.from({ length: ID_LENGTH }, (_, index) =>
      ALPHABET.charAt(Number((bits >> BigInt((ID_LENGTH - 1 - index) * 5)) & 0x1fn)),
    ).join(''),
  );
