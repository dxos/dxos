//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';

import { Bitcoin } from '#types';

import { GAP_LIMIT, deriveAddress, isWatchable, parseExtendedKey, scanExtendedKey } from './xpub.ts';

// The account keys of the BIP44, BIP49 and BIP84 test vectors (mnemonic `abandon … about`), with their published first
// receiving and change addresses.
const XPUB =
  'xpub6BosfCnifzxcFwrSzQiqu2DBVTshkCXacvNsWGYJVVhhawA7d4R5WSWGFNbi8Aw6ZRc1brxMyWMzG3DSSSSoekkudhUd9yLb6qx39T9nMdj';
const YPUB =
  'ypub6Ww3ibxVfGzLrAH1PNcjyAWenMTbbAosGNB6VvmSEgytSER9azLDWCxoJwW7Ke7icmizBMXrzBx9979FfaHxHcrArf3zbeJJJUZPf663zsP';
const ZPUB =
  'zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs';

describe('extended public keys', () => {
  it('derives the addresses of the BIP44, BIP49 and BIP84 test vectors', ({ expect }) => {
    const parse = (value: string) => {
      const parsed = parseExtendedKey(value);
      expect(parsed).toBeDefined();
      return parsed?.key;
    };
    const xpub = parse(XPUB);
    const ypub = parse(YPUB);
    const zpub = parse(ZPUB);
    expect(xpub && deriveAddress(xpub, 'p2pkh', 0, 0)).toBe('1LqBGSKuX5yYUonjxT5qGfpUsXKYYWeabA');
    expect(ypub && deriveAddress(ypub, 'p2sh-p2wpkh', 0, 0)).toBe('37VucYSaXLCAsxYyAPfbSi9eh4iEcbShgf');
    expect(zpub && deriveAddress(zpub, 'p2wpkh', 0, 0)).toBe('bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu');
    expect(zpub && deriveAddress(zpub, 'p2wpkh', 1, 0)).toBe('bc1q8c6fshw2dlwun7ekn9qwf37cu2rn755upcp6el');
  });

  it('accepts extended keys as watchable and rejects a corrupted one', ({ expect }) => {
    const corrupted = `${ZPUB.slice(0, -1)}t`;
    expect(isWatchable(ZPUB)).toBe(true);
    expect(Bitcoin.isAddress(ZPUB)).toBe(false);
    expect(parseExtendedKey(corrupted)).toBeUndefined();
    expect(isWatchable(corrupted)).toBe(false);
  });

  it.effect(
    'walks each branch to the gap limit, and finds change on a script whose receiving branch is unused',
    Effect.fnUntraced(function* ({ expect }) {
      const parsed = parseExtendedKey(XPUB);
      expect(parsed).toBeDefined();
      if (!parsed) {
        return;
      }
      const key = parsed.key;
      const used = new Set([
        deriveAddress(key, 'p2wpkh', 0, 0),
        deriveAddress(key, 'p2wpkh', 0, 5),
        deriveAddress(key, 'p2wpkh', 1, 2),
        deriveAddress(key, 'p2pkh', 1, 0),
      ]);
      const asked: string[] = [];
      const found = yield* scanExtendedKey(parsed, (address) => {
        asked.push(address);
        return Effect.succeed(used.has(address));
      });
      expect(new Set(found)).toEqual(used);
      // p2pkh: a gap on receive, change to index 0 plus a gap; p2wpkh: receive to index 5 plus a gap, change to
      // index 2 plus a gap; p2sh: a gap on each branch.
      expect(asked).toHaveLength(GAP_LIMIT + (1 + GAP_LIMIT) + (6 + GAP_LIMIT) + (3 + GAP_LIMIT) + 2 * GAP_LIMIT);
    }),
  );
});
