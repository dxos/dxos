//
// Copyright 2026 DXOS.org
//

import { log } from '@dxos/log';

export const PENDING_SPACE_INVITATION_KEY = 'dxos:onboarding:pending-space-invitation';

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

export type PendingSpaceInvitationStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Reading `localStorage` throws where site data is blocked. */
const defaultStorage = (): PendingSpaceInvitationStorage | undefined => {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
};

/**
 * A space invitation opened behind the welcome gate, held until there is an identity to redeem it with.
 * Kept in `localStorage` because a magic-link or OAuth sign-in finishes in a new tab.
 */
export class PendingSpaceInvitation {
  /** What storage did not accept, held for as long as the page is open. */
  private _unsaved?: Entry;

  constructor(private readonly _storage: PendingSpaceInvitationStorage | undefined = defaultStorage()) {}

  stash(code: string, account?: AccountInvitation): void {
    this._write({ code, storedAt: Date.now(), account });
  }

  /** The account the held invitation waits for. */
  get account(): AccountInvitation | undefined {
    return this._read()?.account;
  }

  /** Stops the held invitation waiting for an account: there is one now, or its holder chose to go without. */
  settleAccount(): void {
    const entry = this._read();
    if (entry?.account) {
      this._write({ code: entry.code, storedAt: entry.storedAt });
    }
  }

  /** Calls `onChange` when another tab changes what is held. */
  subscribe(onChange: () => void): () => void {
    const listener = ({ key }: StorageEvent) => key === PENDING_SPACE_INVITATION_KEY && onChange();
    // Absent outside a browser.
    globalThis.addEventListener?.('storage', listener);
    return () => globalThis.removeEventListener?.('storage', listener);
  }

  /**
   * Removes and returns the held invitation, unless it waits for an account. Every open tab shares one client and so sees the new identity at once;
   * the lock lets exactly one of them claim it.
   */
  async take(eligible: () => boolean = () => true): Promise<string | undefined> {
    const locks = globalThis.navigator?.locks;
    // Checked once the lock is granted, since the holder's state can change while it waits.
    const claim = () => (eligible() ? this._claim() : undefined);
    try {
      return locks ? await locks.request(PENDING_SPACE_INVITATION_KEY, claim) : claim();
    } catch (error) {
      log.warn('could not claim held space invitation', { error });
      return undefined;
    }
  }

  private _claim(): string | undefined {
    const entry = this._read();
    if (entry?.account) {
      return undefined;
    }
    this._unsaved = undefined;
    this._storage?.removeItem(PENDING_SPACE_INVITATION_KEY);
    return entry?.code;
  }

  private _read(): Entry | undefined {
    try {
      const entry: Partial<Entry> | null =
        this._unsaved ?? JSON.parse(this._storage?.getItem(PENDING_SPACE_INVITATION_KEY) ?? 'null');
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

  private _write(entry: Entry): void {
    this._unsaved = entry;
    try {
      if (this._storage) {
        this._storage.setItem(PENDING_SPACE_INVITATION_KEY, JSON.stringify(entry));
        this._unsaved = undefined;
      }
    } catch (error) {
      log.warn('could not store space invitation', { error });
    }
  }
}
