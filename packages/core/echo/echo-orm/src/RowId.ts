//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';

import { EntityId } from '@dxos/keys';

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

/** Crockford base-32, most significant character first. */
const toEntityId = (bits: bigint): EntityId =>
  EntityId.make(
    Array.from({ length: ID_LENGTH }, (_, index) =>
      ALPHABET.charAt(Number((bits >> BigInt((ID_LENGTH - 1 - index) * 5)) & 0x1fn)),
    ).join(''),
  );
