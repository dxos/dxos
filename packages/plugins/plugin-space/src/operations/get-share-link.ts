// Copyright 2025 DXOS.org

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import * as Operation from '@dxos/compute/Operation';

import { SpaceOperation } from '#types';

import { SpaceOperationConfig } from './helpers.ts';

const handler: Operation.WithHandler<typeof SpaceOperation.GetShareLink> = SpaceOperation.GetShareLink.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* (input) {
      const { InvitationEncoder, Invitation_AuthMethod, Invitation_State, Invitation_Type } = yield* Effect.promise(
        () => import('@dxos/client/invitations'),
      );

      const invitation = yield* Operation.invoke(SpaceOperation.Share, {
        space: input.space,
        type: Invitation_Type.DELEGATED,
        authMethod: Invitation_AuthMethod.KNOWN_PUBLIC_KEY,
        multiUse: input.multiUse ?? true,
        target: input.target,
        role: input.role,
      });

      const invitationCode = yield* Effect.tryPromise(
        () =>
          new Promise<string>((resolve, reject) => {
            invitation.subscribe((inv) => {
              if (inv.state === Invitation_State.CONNECTING) {
                resolve(InvitationEncoder.encode(inv));
              }
            }, reject);
          }),
      );
      const { createInvitationUrl } = yield* Capability.get(SpaceOperationConfig);
      const url = createInvitationUrl(invitationCode);
      if (input.copyToClipboard) {
        yield* Effect.tryPromise(() => navigator.clipboard.writeText(url));
      }
      return url;
    }),
  ),
);
export default handler;
