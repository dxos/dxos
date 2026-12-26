//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { SpaceMember_Role } from '@dxos/client/echo';
import { InvitationEncoder } from '@dxos/client/invitations';
import * as Operation from '@dxos/compute/Operation';
import * as EffectEx from '@dxos/effect/EffectEx';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as ClientEvents from '@dxos/plugin-client/ClientEvents';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import * as Harness from '@dxos/plugin-testing/Harness';

import * as SpacePlugin from '#meta';
import { SpaceOperation } from '#types';

await Harness.preload({ plugins: [ClientPlugin.make({}), SpacePlugin.make({})] });

describe('SpaceOperation.GetShareLink', () => {
  test('admits anyone as an administrator unless the caller narrows it', async ({ expect }) => {
    const harness = await Harness.createComposerTestApp({ plugins: [ClientPlugin.make({}), SpacePlugin.make({})] });
    await using _harness = harness;

    const client = harness.get(ClientCapabilities.Client);
    await EffectEx.runAndForwardErrors(initializeIdentity(client));
    await harness.waitForEvent(ClientEvents.SpacesAvailable);
    const space = await client.spaces.create();
    await space.waitUntilReady();

    const share = async (options: { multiUse?: boolean; role?: SpaceMember_Role }) => {
      const link = await harness.runPromise(Operation.invoke(SpaceOperation.GetShareLink, { space, ...options }));
      const code = new URL(link).searchParams.get('spaceInvitationCode') ?? '';
      const { invitationId } = InvitationEncoder.decode(code);
      // The link leaves out what it admits with, which only the host knows.
      const invitation = space.invitations
        .get()
        .map((candidate) => candidate.get())
        .find((candidate) => candidate.invitationId === invitationId);
      return { multiUse: invitation?.multiUse, role: invitation?.role };
    };

    expect(await share({})).toEqual({ multiUse: true, role: SpaceMember_Role.ADMIN });
    expect(await share({ multiUse: false, role: SpaceMember_Role.EDITOR })).toEqual({
      multiUse: false,
      role: SpaceMember_Role.EDITOR,
    });
  });
});
