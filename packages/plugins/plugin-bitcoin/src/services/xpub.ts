//
// Copyright 2026 DXOS.org
//

import { ripemd160 } from '@noble/hashes/legacy';
import { sha256 } from '@noble/hashes/sha2';
import { bech32, createBase58check } from '@scure/base';
import { HDKey } from '@scure/bip32';
import * as Effect from 'effect/Effect';

import { Bitcoin } from '#types';

/** How an address spends: legacy pay-to-pubkey-hash, SegWit wrapped in pay-to-script-hash, or native SegWit. */
export type Script = 'p2pkh' | 'p2sh-p2wpkh' | 'p2wpkh';

/** A wallet's extended public key, and the scripts its addresses may use. */
export type ExtendedKey = { readonly key: HDKey; readonly scripts: readonly Script[] };

const base58check = createBase58check(sha256);

/**
 * Version bytes of the mainnet extended public keys a wallet exports, and the scripts each implies. An `xpub` names
 * no script: BIP44 wallets use it for legacy addresses, and several hardware wallets export it for SegWit accounts
 * too, so all three are scanned.
 */
const VERSIONS: Readonly<Record<string, { readonly version: number; readonly scripts: readonly Script[] }>> = {
  xpub: { version: 0x0488b21e, scripts: ['p2pkh', 'p2wpkh', 'p2sh-p2wpkh'] },
  ypub: { version: 0x049d7cb2, scripts: ['p2sh-p2wpkh'] },
  zpub: { version: 0x04b24746, scripts: ['p2wpkh'] },
};

/** Decodes an extended public key; undefined when its checksum or version is wrong. */
export const parseExtendedKey = (value: string): ExtendedKey | undefined => {
  const trimmed = value.trim();
  const kind = VERSIONS[trimmed.slice(0, 4)];
  if (!kind) {
    return undefined;
  }
  try {
    return { key: HDKey.fromExtendedKey(trimmed, { public: kind.version, private: 0 }), scripts: kind.scripts };
  } catch {
    return undefined;
  }
};

/**
 * Whether a string is something an account can watch: an address, or an extended public key that decodes, so a key
 * with a bad checksum is refused when the account is added rather than failing every sync.
 */
export const isWatchable = (value: string): boolean =>
  Bitcoin.isAddress(value) || parseExtendedKey(value) !== undefined;

const hash160 = (bytes: Uint8Array): Uint8Array => ripemd160(sha256(bytes));

const withPrefix = (prefix: number, bytes: Uint8Array): Uint8Array => {
  const out = new Uint8Array(bytes.length + 1);
  out[0] = prefix;
  out.set(bytes, 1);
  return out;
};

/** The address of a compressed public key under a script. */
export const addressOf = (publicKey: Uint8Array, script: Script): string => {
  const keyHash = hash160(publicKey);
  switch (script) {
    case 'p2pkh':
      return base58check.encode(withPrefix(0x00, keyHash));
    case 'p2wpkh':
      return bech32.encode('bc', [0, ...bech32.toWords(keyHash)]);
    case 'p2sh-p2wpkh': {
      // The redeem script `OP_0 <20-byte key hash>`.
      const redeem = new Uint8Array(22);
      redeem[0] = 0x00;
      redeem[1] = 0x14;
      redeem.set(keyHash, 2);
      return base58check.encode(withPrefix(0x05, hash160(redeem)));
    }
  }
};

/** Chain 0 holds receiving addresses, chain 1 the change a wallet sends back to itself. */
export type Branch = 0 | 1;

/** The address at `branch/index` below the extended key, under a script. */
export const deriveAddress = (key: HDKey, script: Script, branch: Branch, index: number): string => {
  const { publicKey } = key.deriveChild(branch).deriveChild(index);
  if (!publicKey) {
    throw new Error('Extended key has no public key.');
  }
  return addressOf(publicKey, script);
};

/** Consecutive unused addresses after which a branch is taken to hold no more, as wallets following BIP44 stop. */
export const GAP_LIMIT = 20;

/**
 * The used addresses of an extended key: on each script it may use, the receiving and change branches are walked
 * until {@link GAP_LIMIT} unused addresses in a row, each branch on its own, since coins can reach a change address
 * that no receipt preceded. `isUsed` answers from the chain.
 */
export const scanExtendedKey = Effect.fn('scanExtendedKey')(function* <E, R>(
  { key, scripts }: ExtendedKey,
  isUsed: (address: string) => Effect.Effect<boolean, E, R>,
) {
  const used: string[] = [];
  for (const script of scripts) {
    for (const branch of [0, 1] as const) {
      let gap = 0;
      for (let index = 0; gap < GAP_LIMIT; index++) {
        const address = deriveAddress(key, script, branch, index);
        if (yield* isUsed(address)) {
          used.push(address);
          gap = 0;
        } else {
          gap++;
        }
      }
    }
  }
  return used;
});
