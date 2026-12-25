//
// Copyright 2026 DXOS.org
//

import { type Entity } from '@dxos/echo';

/** Properties whose text is a secret, which a debug view must not put on screen. */
const SECRET_KEYS = new Set(['token', 'accessToken', 'refreshToken', 'apiKey', 'secret', 'password']);

/** Replaces the text of a secret property; every other value is returned as it is. */
export const redactSecret = <T>(key: string, value: T): T | string =>
  SECRET_KEYS.has(key) && typeof value === 'string' && value.length > 0 ? '[redacted]' : value;

/** A schema can name a secret property as its label, which only the value gives away. */
export const redactLabel = (
  entity: Entity.Unknown | Entity.Snapshot,
  label: string | undefined,
): string | undefined => {
  const secret = [...SECRET_KEYS].find((key) => Reflect.get(entity, key) === label);
  return secret && label ? redactSecret(secret, label) : label;
};
