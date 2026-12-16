//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Atom from 'effect/reactivity/Atom';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as CreateAtom from '@dxos/app-graph/CreateAtom';
import { CallsServiceClient } from '@dxos/client/calls';
import { Context } from '@dxos/context';
import { EID } from '@dxos/keys';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';

import { CallsCapabilities } from '#types';

import { CallManager } from '../calls/index.ts';

export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const client = yield* ClientCapabilities.Client;
    const registry = yield* Capabilities.AtomRegistry;
    const identity = yield* ClientCapabilities.IdentityService;
    const session = yield* CallsCapabilities.Session;
    const media = yield* CallsCapabilities.MediaService;
    client.config.getOrThrow('runtime.services.edge.url');
    // Read per call: `client.edge` invariants while EDGE is unavailable, which must not fail the plugin's activation.
    const calls = () => new CallsServiceClient(client.edge.http);
    // A call for an object (a meeting, a channel) is in that object's space, whose members name its participants.
    const members = Atom.family((roomId: string) =>
      Atom.make((get) => {
        const roomKey = EID.tryParse(roomId);
        const spaceId = roomKey && EID.getSpaceId(roomKey);
        const spaces = spaceId ? get(CreateAtom.fromObservable(client.spaces)) : undefined;
        const space = spaces?.find((candidate) => candidate.id === spaceId);
        return space ? get(CreateAtom.fromObservable(space.members)) : [];
      }),
    );
    const callManager = new CallManager({
      registry,
      identity,
      session,
      media,
      joinRoom: (request) => calls().joinCallRoom(Context.default(), request),
      findRoomMeeting: (roomId) => calls().findCallRoomMeeting(Context.default(), roomId),
      listMeetingParticipants: (meetingId) => calls().listMeetingParticipants(Context.default(), meetingId),
      members,
    });
    yield* Effect.tryPromise(() => callManager.open());

    yield* Effect.addFinalizer(() => Effect.sync(() => void callManager.close()));
    return Capability.contribute(CallsCapabilities.Manager, callManager);
  }),
);
