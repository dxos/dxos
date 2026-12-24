//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as AsyncResult from 'effect/reactivity/AsyncResult';
import * as Atom from 'effect/reactivity/Atom';

import * as Account from '@dxos/app-toolkit/Account';

export type AccountCheckOptions = {
  /** Changes when the answer may have: with the identity, or an account seen elsewhere in the app. */
  key: Atom.Atom<string | undefined>;
  /** Asks for the identity's account, and rejects without one; `undefined` while there is nobody to ask. */
  getAccount: Atom.Atom<(() => Promise<unknown>) | undefined>;
};

/** Whether the service refused because the identity has no account. */
export const isAccountMissing = (error: unknown): boolean => {
  const type = Account.accountErrorType(error);
  return type === 'no_account' || type === 'identity_not_associated_with_account';
};

export type AccountCheck = {
  /** Whether the identity is known to have no account, asked anew by each atom made: one for each control shown. */
  makeMissing: () => Atom.Atom<boolean>;
  /** Incremented when the service refuses for want of an account, which is all there is to go by with nobody to ask. */
  refusals: Atom.Writable<number>;
};

/**
 * Neither answer outlives the control it was given to, and a failure for another reason is no answer: nobody with an
 * account is kept out by a stale or a missing one.
 */
export const makeAccountCheck = ({ key, getAccount }: AccountCheckOptions): AccountCheck => {
  const refusals = Atom.make(0);
  return {
    refusals,
    makeMissing: () => {
      const check = Atom.make((get) => {
        get(key);
        const request = get(getAccount);
        return Effect.promise(async () => (request ? request().then(() => false, isAccountMissing) : false));
      });
      // Refusals from before the control was shown, or for another key, say nothing about now.
      const seen = Atom.make((get) => {
        get(key);
        return get.once(refusals);
      });
      return Atom.make((get) => {
        const asked = AsyncResult.getOrElse(get(check), () => false);
        return get(refusals) > get(seen) || asked;
      });
    },
  };
};
