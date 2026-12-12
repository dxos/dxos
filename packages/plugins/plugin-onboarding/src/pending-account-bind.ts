//
// Copyright 2026 DXOS.org
//

import { log } from '@dxos/log';

export const PENDING_ACCOUNT_BIND_KEY = 'dxos:onboarding:pending-account-bind';

/** Past this the sign-up was abandoned; binding a later identity to the email would surprise the user. */
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

type Entry = { email: string; storedAt: number };

export type PendingAccountBindStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Reading `localStorage` throws where site data is blocked. */
const defaultStorage = (): PendingAccountBindStorage | undefined => {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
};

/**
 * An email the hub asked to bind to a new local identity (the test-email sign-up), held until the hub admits it.
 * Kept in `localStorage` because the page can go away between creating the identity and the hub's answer.
 */
export class PendingAccountBind {
  constructor(private readonly _storage: PendingAccountBindStorage | undefined = defaultStorage()) {}

  stash(email: string): void {
    try {
      this._storage?.setItem(PENDING_ACCOUNT_BIND_KEY, JSON.stringify({ email, storedAt: Date.now() } satisfies Entry));
    } catch (error) {
      log.warn('could not hold account bind', { error });
    }
  }

  /** The held email, left in place: it is cleared only once the hub admits the bind. */
  peek(): string | undefined {
    try {
      const raw = this._storage?.getItem(PENDING_ACCOUNT_BIND_KEY);
      if (!raw) {
        return undefined;
      }
      const entry: Partial<Entry> = JSON.parse(raw);
      if (typeof entry.email !== 'string' || typeof entry.storedAt !== 'number') {
        return undefined;
      }
      if (Date.now() - entry.storedAt >= MAX_AGE_MS) {
        this.clear();
        return undefined;
      }
      return entry.email;
    } catch (error) {
      log.warn('could not read held account bind', { error });
      return undefined;
    }
  }

  clear(): void {
    try {
      this._storage?.removeItem(PENDING_ACCOUNT_BIND_KEY);
    } catch (error) {
      log.warn('could not drop held account bind', { error });
    }
  }
}
