//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as ToolkitAccount from '@dxos/app-toolkit/Account';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as EffectEx from '@dxos/effect/EffectEx';
import { log } from '@dxos/log';
import * as Account from '@dxos/plugin-client/Account';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';

import { OnboardingManager } from '../onboarding-manager.ts';
import { whenAtom, whenDeviceKnown } from '../util.ts';
import { DEFAULT_INVITATION_PROP, OnboardingCapabilities, type OnboardingOptions } from './capabilities.ts';

const DEVICE_TIMEOUT = 5_000;

export default Capability.makeModule(
  Effect.fnUntraced(function* ({ invitationProp = DEFAULT_INVITATION_PROP }: OnboardingOptions) {
    const { invokePromise } = yield* Capabilities.OperationInvoker;
    const client = yield* ClientCapabilities.Client;
    const identityService = yield* ClientCapabilities.IdentityService;
    const layoutAtom = yield* AppCapabilities.Layout;
    const registry = yield* Capabilities.AtomRegistry;
    const searchProps = new URLSearchParams(window.location.search);
    const hubUrl = Account.getHubUrl(client.config);

    const token = searchProps.get('token') ?? undefined;
    const manager = new OnboardingManager({
      invokePromise,
      client,
      hubUrl,
      token,
      recoverIdentity: searchProps.get('recoverIdentity') === 'true',
      deviceInvitationCode: searchProps.get('deviceInvitationCode') ?? undefined,
      spaceInvitationCode: searchProps.get(invitationProp) ?? undefined,
      accountInvitationCode: searchProps.get('accountInvitationCode') ?? undefined,
      email: searchProps.get('email') ?? undefined,
      getAccountStatus: async (ctx) => {
        await whenDeviceKnown(ctx, client, { timeout: DEVICE_TIMEOUT });
        const edgeIdentity = Option.getOrUndefined(identityService.getEdgeIdentity());
        if (!hubUrl || !edgeIdentity) {
          return 'unknown';
        }
        const hub = ToolkitAccount.createHubClient(hubUrl);
        hub.setIdentity(edgeIdentity);
        return EffectEx.runPromise(ToolkitAccount.getStatus({ hub }));
      },
      whenDialogClosed: (ctx) => whenAtom(ctx, registry, layoutAtom, ({ dialogOpen }) => !dialogOpen),
    });

    // Don't block the `Startup` activation event on `initialize()`. The manager
    // is contributed synchronously so the framework treats this module as
    // activated immediately; identity creation, agent provisioning, and
    // credential queries continue in the background. Consumers reading
    // `OnboardingCapabilities.Onboarding` get a manager whose state is observable
    // via the `client.halo.identity` / `client.halo.credentials` subscriptions
    // wired up in the constructor.
    void manager.initialize().catch((error) => log.catch(error));

    yield* Effect.addFinalizer(() => Effect.promise(() => manager.destroy().catch((error) => log.catch(error))));
    return [
      Capability.contribute(OnboardingCapabilities.Onboarding, manager),
      Capability.contribute(ClientCapabilities.OnIdentityDeleted, ({ target }) =>
        Effect.tryPromise(() => manager.onIdentityDeleted({ target })),
      ),
    ];
  }),
);
