//
// Copyright 2026 DXOS.org
//

import { log } from '@dxos/log';

/** Holds an invitation that waits for an identity only, the newest one opened. */
export const PENDING_SPACE_INVITATION_KEY = 'dxos:onboarding:pending-space-invitation';

/**
 * Starts the key of an invitation that came with an account to create, each of which has its own. An older version of
 * the app open in another tab reads only the key above, and would use one before its account exists.
 */
const WITH_ACCOUNT_KEY_PREFIX = `${PENDING_SPACE_INVITATION_KEY}/`;

/** Past this the link is stale: the user abandoned the sign-in, and the invitation has likely expired. */
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

/** An account to create, from the same link as the space invitation. */
export type AccountInvitation = { code: string; email: string };

type Entry = {
  code: string;
  storedAt: number;
  /** Set until its holder has an account or declines one; the space waits for that. */
  account?: AccountInvitation;
};

export type PendingSpaceInvitationStorage = Pick<Storage, 'getItem' | 'key' | 'length' | 'removeItem' | 'setItem'>;

/** Reading `localStorage` throws where site data is blocked. */
const defaultStorage = (): PendingSpaceInvitationStorage | undefined => {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
};

/**
 * Space invitations opened behind the welcome gate, held until there is an identity to redeem them with.
 * Kept in `localStorage` because a magic-link or OAuth sign-in finishes in a new tab.
 */
export class PendingSpaceInvitation {
  /** What storage did not accept, by key; held for as long as the page is open. */
  private readonly _unsaved = new Map<string, Entry>();

  constructor(private readonly _storage: PendingSpaceInvitationStorage | undefined = defaultStorage()) {}

  /** Resolves whether the invitation outlives the page. */
  stash(code: string, account?: AccountInvitation): boolean {
    const key = account ? WITH_ACCOUNT_KEY_PREFIX + code : PENDING_SPACE_INVITATION_KEY;
    const held = account && this._read(key);
    // Opened again once it no longer waits for the account, it need not start to.
    if (!held || held.account) {
      this._write(key, { code, storedAt: Date.now(), account });
    }
    return !this._unsaved.has(key);
  }

  /** The account an invitation waits for; the newest, if several do. */
  get account(): AccountInvitation | undefined {
    return this._held().findLast(([, { account }]) => account)?.[1].account;
  }

  /**
   * Stops invitations waiting for an account: all of them, since there is one now, or the one that came with
   * `accountCode`, whose holder chose to go without.
   */
  async settleAccount({
    accountCode,
    eligible = () => true,
  }: { accountCode?: string; eligible?: () => boolean } = {}): Promise<void> {
    const settle = () => {
      // Checked once the lock is granted, as in `take`.
      if (!eligible()) {
        return;
      }
      for (const [key, { account, ...entry }] of this._held()) {
        if (account && (accountCode === undefined || account.code === accountCode)) {
          this._write(key, entry);
        }
      }
    };
    try {
      await this._locked(settle);
    } catch (error) {
      log.warn('could not lock held space invitations', { error });
      // Left waiting, they would shut the user out.
      settle();
    }
  }

  /** Calls `onChange` when another tab changes what is held. */
  subscribe(onChange: () => void): () => void {
    const listener = ({ key }: StorageEvent) => key?.startsWith(PENDING_SPACE_INVITATION_KEY) && onChange();
    // Absent outside a browser.
    globalThis.addEventListener?.('storage', listener);
    return () => globalThis.removeEventListener?.('storage', listener);
  }

  /**
   * Removes and returns the oldest held invitation that waits for no account. Every open tab shares one client and so
   * sees the new identity at once; the lock lets exactly one of them claim it.
   */
  async take(eligible: () => boolean = () => true): Promise<string | undefined> {
    try {
      // Checked once the lock is granted, since the holder's state can change while it waits.
      return await this._locked(() => (eligible() ? this._claim() : undefined));
    } catch (error) {
      log.warn('could not claim held space invitation', { error });
      return undefined;
    }
  }

  private async _locked<T>(callback: () => T): Promise<T> {
    const locks = globalThis.navigator?.locks;
    return locks ? await locks.request(PENDING_SPACE_INVITATION_KEY, callback) : callback();
  }

  private _claim(): string | undefined {
    const [key, entry] = this._held().find(([, { account }]) => !account) ?? [];
    if (!key || !entry) {
      return undefined;
    }
    this._unsaved.delete(key);
    // Another tab can have stored a different one there since.
    if (this._read(key)?.code === entry.code) {
      this._storage?.removeItem(key);
    }
    return entry.code;
  }

  /** What is held, by key, oldest first. */
  private _held(): [string, Entry][] {
    const keys = new Set([...this._unsaved.keys(), PENDING_SPACE_INVITATION_KEY]);
    for (let index = 0; index < (this._storage?.length ?? 0); index++) {
      const key = this._storage?.key(index);
      if (key?.startsWith(WITH_ACCOUNT_KEY_PREFIX)) {
        keys.add(key);
      }
    }
    return [...keys]
      .flatMap((key): [string, Entry][] => {
        const entry = this._read(key);
        if (entry) {
          return [[key, entry]];
        }
        // Expired, or not one of these.
        this._unsaved.delete(key);
        this._storage?.removeItem(key);
        return [];
      })
      .sort(([, left], [, right]) => left.storedAt - right.storedAt);
  }

  private _read(key: string): Entry | undefined {
    try {
      const entry: Partial<Entry> | null = this._unsaved.get(key) ?? JSON.parse(this._storage?.getItem(key) ?? 'null');
      if (!entry) {
        return undefined;
      }
      const { code, storedAt, account } = entry;
      if (typeof code !== 'string' || typeof storedAt !== 'number' || Date.now() - storedAt >= MAX_AGE_MS) {
        return undefined;
      }
      return { code, storedAt, account };
    } catch (error) {
      log.warn('could not read held space invitation', { error });
      return undefined;
    }
  }

  private _write(key: string, entry: Entry): void {
    this._unsaved.set(key, entry);
    try {
      if (this._storage) {
        this._storage.setItem(key, JSON.stringify(entry));
        this._unsaved.delete(key);
      }
    } catch (error) {
      log.warn('could not store space invitation', { error });
    }
  }
}
