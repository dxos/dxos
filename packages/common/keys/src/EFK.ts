//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

import { invariant } from '@dxos/invariant';

import { SpaceId } from './space-id.ts';
import type * as URI from './URI.ts';

// The id group admits only what `encodeURIComponent` leaves or writes, less `!'()*`.
const ADDRESS_REGEXP = /^echo-fk:([A-Z2-7]+):([A-Za-z0-9._~-]+):((?:[A-Za-z0-9._~-]|%[0-9A-F]{2})+)$/;

/**
 * Addresses a row of an external source mounted in a space. Uses the `echo-fk:` URI scheme.
 *
 * Form: `echo-fk:<spaceId>:<mount>:<id>`, with the id percent-encoded by {@link encodeId}. Two
 * addresses name the same row only when they are the same string, so nothing is normalized on read.
 *
 * @example
 * ```
 * echo-fk:BA25QRC2FEWCSAMRP4RZL65LWJ7352CKE:crm:organizations%2F12
 * ```
 */
export type EFK = URI.URI & { readonly __EFK: unique symbol };

/**
 * Returns true if the value has the `echo-fk:` scheme; a prefix test, as `EID.isEID` is.
 */
export const isEFK = (value: unknown): value is EFK => typeof value === 'string' && value.startsWith('echo-fk:');

/**
 * Percent-encodes every character other than a letter, a digit and `-._~`. Throws for a lone surrogate.
 */
export const encodeId = (id: string): string =>
  encodeURIComponent(id).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);

/**
 * Constructs an address. Throws for an invalid space, a mount with a character outside letters,
 * digits and `-._~`, an empty id, or an id with a lone surrogate.
 */
export const make = ({ spaceId, mount, id }: { spaceId: SpaceId; mount: string; id: string }): EFK =>
  parse(`echo-fk:${spaceId}:${mount}:${encodeId(id)}`);

/**
 * Like `parse` but returns undefined on failure instead of throwing.
 */
export const tryParse = (uri: string): EFK | undefined => (isEFK(uri) && split(uri) ? uri : undefined);

/**
 * Parses a string to EFK. Throws for any spelling `make` does not write.
 */
export const parse = (uri: string): EFK => {
  const address = tryParse(uri);
  if (address === undefined) {
    throw new Error(`Invalid EFK: ${uri}`);
  }
  return address;
};

export const getSpaceId = (address: EFK): SpaceId => getParts(address).spaceId;

export const getMount = (address: EFK): string => getParts(address).mount;

/**
 * Returns the id as the mount issued it, decoded.
 */
export const getId = (address: EFK): string => getParts(address).id;

/**
 * Effect Schema for EFK validation.
 */
// `toType` makes it identity-encoded, so consumers can refine without the encode/decode types diverging.
const Schema_: Schema.Codec<EFK, EFK> = Schema.toType(
  Schema.String.pipe(
    Schema.refine((value): value is EFK => tryParse(value) !== undefined, {
      message: 'Invalid EFK: expected echo-fk:<spaceId>:<mount>:<id>',
    }),
    Schema.annotate({
      title: 'EFK',
      description: 'URI of a row of a mounted external source: echo-fk:<spaceId>:<mount>:<id>',
    }),
  ),
);
export { Schema_ as Schema };

const getParts = (address: EFK) => {
  const parts = split(address);
  invariant(parts, 'Invalid EFK');
  return parts;
};

const split = (uri: string): { spaceId: SpaceId; mount: string; id: string } | undefined => {
  const match = ADDRESS_REGEXP.exec(uri);
  if (!match) {
    return undefined;
  }
  const [, spaceId, mount, encoded] = match;
  const id = decodeId(encoded);
  return SpaceId.isValid(spaceId) && id !== undefined && encodeId(id) === encoded ? { spaceId, mount, id } : undefined;
};

const decodeId = (encoded: string): string | undefined => {
  try {
    return decodeURIComponent(encoded);
  } catch {
    // Bytes that are not UTF-8.
    return undefined;
  }
};
