//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import * as Account from '@dxos/app-toolkit/Account';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';

import { DEFAULT_INVITATION_PROP, OnboardingCapabilities, type OnboardingOptions } from './capabilities.ts';

/**
 * NavigationHandler for links that carry both a space and an account invitation, which plugin-space leaves alone.
 * The manager takes the one the app starts from out of the URL by itself; this passes on one opened later, as a native
 * deep link is.
 */
export default Capability.makeModule(
  Effect.fnUntraced(function* ({ invitationProp = DEFAULT_INVITATION_PROP }: OnboardingOptions) {
    const capabilities = yield* Capability.Service;

    const open = Effect.gen(function* () {
      const manager = yield* Capability.waitFor(OnboardingCapabilities.Onboarding);
      // Read again, since the manager can have taken the link while this waited for it.
      const url = new URL(window.location.href);
      const spaceCode = url.searchParams.get(invitationProp);
      const account = Account.readAccountInvitation(url);
      if (spaceCode && account) {
        yield* Effect.promise(() =>
          manager.openInvitation({ spaceCode, accountCode: account.code, email: account.email }),
        );
      }
    }).pipe(Effect.provideService(Capability.Service, capabilities));

    return Capability.contribute(AppCapabilities.NavigationHandler, (url: URL) =>
      // Detached because URL projection waits on every handler, and the manager waits for the client.
      Account.readAccountInvitation(url) ? Effect.forkDetach(open).pipe(Effect.asVoid) : Effect.void,
    );
  }),
);
