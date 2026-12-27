//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Atom from 'effect/reactivity/Atom';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as ToolkitAccount from '@dxos/app-toolkit/Account';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import { EdgeServiceName, getEdgeServiceEndpoint } from '@dxos/config';
import { Context } from '@dxos/context';
import { Identity } from '@dxos/halo';
import { log } from '@dxos/log';
import * as Account from '@dxos/plugin-client/Account';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import { type Label } from '@dxos/ui-types';

import { type DisplayNameDialogProps } from '#containers';
import { CallsCapabilities } from '#types';

import { makeAccountCheck } from '../calls/account-check.ts';
import { DISPLAY_NAME_DIALOG } from '../constants.ts';
import { CallsNamespace } from '../namespace.ts';

const ACCOUNT_REQUIRED: Label = ['account-required.message', { ns: CallsNamespace.key }];

const CLOUDFLARE_TRANSPORT_KIND = 'org.dxos.call.transport.cloudflare';

/** Built-in Cloudflare {@link CallsCapabilities.CallTransportProvider} over `CallManager`. */
export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    // Presence of a transport provider is what the UI offers a call on, so an unconfigured calls
    // service must contribute nothing rather than let `join()` fail behind an enabled control.
    const client = yield* ClientCapabilities.Client;
    if (!getEdgeServiceEndpoint(client.config, EdgeServiceName.Calls)) {
      log('cloudflare call transport disabled: calls service is not configured');
      return [];
    }

    // Resolve the manager lazily in callbacks so this module does not force the
    // manager's activation ordering.
    const capabilities = yield* Capability.Service;

    const hubAtom = yield* Capability.atom(ClientCapabilities.HubHttpClient);
    const identityServiceAtom = yield* Capability.atom(ClientCapabilities.IdentityService);
    const accountCacheAtom = yield* Capability.atom(ClientCapabilities.AccountCache);
    const accountCheck = makeAccountCheck({
      key: Atom.make((get) => {
        const [accountCache] = get(accountCacheAtom);
        return accountCache && get(accountCache).account?.identityDid;
      }),
      getAccount: Atom.make((get) => {
        const [hub] = get(hubAtom);
        const [identityService] = get(identityServiceAtom);
        if (!hub || !identityService || Option.isNone(get(Identity.atom(identityService)))) {
          return undefined;
        }
        return async () => {
          const edgeIdentity = identityService.getEdgeIdentity();
          if (Option.isSome(edgeIdentity)) {
            hub.setIdentity(edgeIdentity.value);
          }
          return hub.getAccount(Context.default());
        };
      }),
    });

    /** Explains a missing account and leads to where to get one; anything else shows as the service put it. */
    const showError = async (error: unknown) => {
      const { invokePromise } = capabilities.get(Capabilities.OperationInvoker);
      const accountRequired = ToolkitAccount.isAccountMissing(error);
      if (accountRequired) {
        capabilities.get(Capabilities.AtomRegistry).update(accountCheck.refusals, (count) => count + 1);
      }
      await invokePromise(LayoutOperation.AddToast, {
        id: `${CallsNamespace.key}.join-failed`,
        icon: 'ph--warning--regular',
        title: ['join-failed.title', { ns: CallsNamespace.key }],
        description: accountRequired ? ACCOUNT_REQUIRED : error instanceof Error ? error.message : String(error),
        // The account panel exists only where there is a hub to ask.
        ...(accountRequired &&
          capabilities.getAll(ClientCapabilities.HubHttpClient).length > 0 && {
            actionLabel: ['open-account.button', { ns: CallsNamespace.key }],
            actionAlt: ['open-account.button', { ns: CallsNamespace.key }],
            onAction: async () => {
              await invokePromise(LayoutOperation.SwitchWorkspace, { subject: Account.workspacePath });
              await invokePromise(LayoutOperation.Open, { subject: [Account.path(Account.Account)] });
            },
          }),
      });
    };

    // Counts the joins asked for. One that waits for a name goes ahead only if no other came after it.
    let latestRequest = 0;

    const join = async (roomId: string) => {
      const callManager = capabilities.get(CallsCapabilities.Manager);
      try {
        // Joining is exclusive — a second join is ignored (and `setRoomId` is ignored while joined),
        // so leave any in-progress call before switching rooms.
        if (callManager.joined) {
          await callManager.leave();
        }
        callManager.setRoomId(roomId);
        await callManager.join();
      } catch (error) {
        // Shown here, so that no control that starts a call can fail in silence.
        await showError(error);
        throw error;
      }
    };

    return Capability.contribute(CallsCapabilities.CallTransportProvider, {
      kind: CLOUDFLARE_TRANSPORT_KIND,
      label: 'Cloudflare',
      makeUnavailable: () => {
        const missing = accountCheck.makeMissing();
        return Atom.make((get) => (get(missing) ? ACCOUNT_REQUIRED : undefined));
      },
      join: async (roomId) => {
        const request = ++latestRequest;
        const identity = capabilities.get(ClientCapabilities.IdentityService).getSnapshot();
        // Asked here, so that no control that starts a call can skip it.
        if (Option.isSome(identity) && !identity.value.displayName?.trim()) {
          const { invokePromise } = capabilities.get(Capabilities.OperationInvoker);
          await invokePromise(LayoutOperation.UpdateDialog, {
            subject: DISPLAY_NAME_DIALOG,
            props: {
              onSaved: async () => {
                if (request === latestRequest) {
                  await join(roomId);
                }
              },
            } satisfies DisplayNameDialogProps,
          });
          return;
        }
        await join(roomId);
      },
      leave: async () => {
        const callManager = capabilities.get(CallsCapabilities.Manager);
        await callManager.leave();
      },
    });
  }),
);
