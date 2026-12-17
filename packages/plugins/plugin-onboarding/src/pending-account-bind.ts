//
// Copyright 2026 DXOS.org
//

import { log } from '@dxos/log';

export const PENDING_ACCOUNT_BIND_KEY = 'dxos:onboarding:pending-account-bind';

/** Past this the sign-up was abandoned; binding a later identity to the email would surprise the user. */
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

/** A test-email sign-up waiting for the hub to admit its identity. */
export type PendingAccountBindEntry = {
  email: string;
  /** The hub the sign-up started on; another hub never sees this bind. */
  hubUrl: string;
  /** The identity created for the sign-up, once it exists; a later boot binds only this identity. */
  identityDid?: string;
};

type StoredEntry = PendingAccountBindEntry & { storedAt: number };

export type PendingAccountBindStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Reading `localStorage` throws where site data is blocked. */
const defaultStorage = (): PendingAccountBindStorage | undefined => {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
};

const isStoredEntry = (value: unknown): value is StoredEntry => {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const entry: Partial<Record<keyof StoredEntry, unknown>> = value;
  return (
    typeof entry.email === 'string' &&
    typeof entry.hubUrl === 'string' &&
    typeof entry.storedAt === 'number' &&
    (entry.identityDid === undefined || typeof entry.identityDid === 'string')
  );
};

/**
 * A test-email sign-up held until the hub admits its identity. Kept in `localStorage` because the page can go away
 * between creating the identity and the hub's answer; kept in memory as well where storage refuses the write, so the
 * page that started the sign-up still binds.
 */
export class PendingAccountBind {
  #memory?: StoredEntry;

  constructor(private readonly _storage: PendingAccountBindStorage | undefined = defaultStorage()) {}

  stash(entry: PendingAccountBindEntry): void {
    this.#write({ ...entry, storedAt: Date.now() });
  }

  /** Records the identity created for the held sign-up. */
  assign(identityDid: string): void {
    const entry = this.#read();
    if (entry) {
      this.#write({ ...entry, identityDid });
    }
  }

  /** The held sign-up, left in place: it is cleared only once the hub admits the bind. */
  peek(): PendingAccountBindEntry | undefined {
    const entry = this.#read();
    if (!entry) {
      return undefined;
    }
    const { storedAt: _, ...held } = entry;
    return held;
  }

  clear(): void {
    this.#memory = undefined;
    try {
      this._storage?.removeItem(PENDING_ACCOUNT_BIND_KEY);
    } catch (error) {
      log.warn('could not drop held account bind', { error });
    }
  }

  #write(entry: StoredEntry): void {
    if (!this._storage) {
      log.warn('no storage for account bind; holding it for this page only', { key: PENDING_ACCOUNT_BIND_KEY });
      this.#memory = entry;
      return;
    }
    try {
      this._storage.setItem(PENDING_ACCOUNT_BIND_KEY, JSON.stringify(entry));
      this.#memory = undefined;
    } catch (error) {
      log.warn('could not store account bind; holding it for this page only', { key: PENDING_ACCOUNT_BIND_KEY, error });
      this.#memory = entry;
    }
  }

  #read(): StoredEntry | undefined {
    let raw: string | null | undefined;
    try {
      raw = this._storage?.getItem(PENDING_ACCOUNT_BIND_KEY);
    } catch (error) {
      log.warn('could not read held account bind', { error });
    }
    const entry = raw ? this.#parse(raw) : this.#memory;
    if (!entry) {
      return undefined;
    }
    const age = Date.now() - entry.storedAt;
    if (age < 0 || age >= MAX_AGE_MS) {
      this.clear();
      return undefined;
    }
    return entry;
  }

  /** Drops an entry it cannot read, so a corrupt or older-format value does not linger. */
  #parse(raw: string): StoredEntry | undefined {
    try {
      const value: unknown = JSON.parse(raw);
      if (isStoredEntry(value)) {
        return value;
      }
    } catch {}
    this.clear();
    return undefined;
  }
}
