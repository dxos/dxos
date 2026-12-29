//
// Copyright 2024 DXOS.org
//

import { create } from '@bufbuild/protobuf';
import { afterEach, beforeEach, describe, expect, onTestFinished, test } from 'vitest';

import { type PushStream, Trigger, sleep, waitForCondition } from '@dxos/async';
import { Context } from '@dxos/context';
import { PublicKey } from '@dxos/keys';
import { fromPublicKey, requirePublicKey, toPublicKey } from '@dxos/protocols/buf';
import {
  Invitation,
  Invitation_AuthMethod,
  Invitation_Kind,
  Invitation_State,
  Invitation_Type,
} from '@dxos/protocols/buf/dxos/client/invitation_pb';
import {
  SwarmEvent_PeerAvailableSchema,
  SwarmEvent_PeerLeftSchema,
  SwarmEventSchema,
} from '@dxos/protocols/buf/dxos/edge/signal_pb';
import { openAndClose } from '@dxos/test-utils';
import { type StartSpanOptions, TRACE_PROCESSOR, type TracingBackend } from '@dxos/tracing';
import { range } from '@dxos/util';

import { type InvitationProtocol } from '../../contracts/invitation-protocol.ts';
import { TestBuilder, type TestPeer } from '../testing/index.ts';
import { InvitationsHandler } from './invitations-handler.ts';
import { SpaceInvitationProtocol } from './space-invitation-protocol.ts';

interface PeerSetup {
  ctx: Context;
  peer: TestPeer;
  sink: StateUpdateSink;
  protocol: InvitationProtocol;
  handler: InvitationsHandler;
  spaceKey: PublicKey;
}

type StateUpdateSink = PushStream<Invitation> & {
  sink: Invitation[];
  lastState: Invitation_State | undefined;
  hasState(startingFrom: number, state: Invitation_State): boolean;
  waitFor(state: Invitation_State): Promise<void>;
};

// TODO(burdon): Flaky.
const describeFlaky = describe.skipIf(process.env.CI && !process.env.RUN_FLAKY_TESTS);

describe('InvitationHandler', { timeout: 30_000 }, () => {
  let testBuilder: TestBuilder;

  beforeEach(() => {
    testBuilder = new TestBuilder();
  });

  describeFlaky('delegated invitations', { retry: 3 }, () => {
    for (const multiUse of [false, true]) {
      test(`base case success multiUse=${multiUse}`, async () => {
        const host = await createPeer();
        const invitation = await createInvitation(host, { multiUse });
        await hostInvitation(host, invitation);

        const guest = await createPeer(host.spaceKey);
        await performAuth(guest, invitation);

        await waitForCondition({ condition: () => guest.ctx.disposed });
        if (multiUse) {
          expect(host.ctx.disposed).to.be.false;
        } else {
          await waitForCondition({ condition: () => host.ctx.disposed });
        }
      });
    }

    test('invitation timeout', async () => {
      const host = await createPeer();
      const invitation = await createInvitation(host, {
        timeout: 100,
      });
      await hostInvitation(host, invitation);

      const guest = await createPeer(host.spaceKey);
      await acceptInvitation(guest, invitation);

      await guest.sink.waitFor(Invitation_State.READY_FOR_AUTHENTICATION);
      await sleep(200);
      await host.sink.waitFor(Invitation_State.CONNECTING);
      await guest.sink.waitFor(Invitation_State.TIMEOUT);

      await sleep(10);
      expect(host.ctx.disposed).to.be.false;
      expect(guest.ctx.disposed).to.be.false;
    });

    test('host ctx active after guest disconnects', async () => {
      const host = await createPeer();
      const invitation = await createInvitation(host, {
        timeout: 100,
      });
      await hostInvitation(host, invitation);

      const guest = await createPeer(host.spaceKey);
      await acceptInvitation(guest, invitation);

      await guest.sink.waitFor(Invitation_State.READY_FOR_AUTHENTICATION);
      await guest.peer.networkManager.close(Context.default());
      await host.sink.waitFor(Invitation_State.CONNECTING);

      await sleep(10);
      expect(host.ctx.disposed).to.be.false;
    });

    test('invitation success after first guest error', async () => {
      const host = await createPeer();
      const invitation = await createInvitation(host);
      await hostInvitation(host, invitation);

      const badGuest = await createPeer(host.spaceKey);
      await failAuth(badGuest, invitation);
      await badGuest.sink.waitFor(Invitation_State.ERROR);

      const goodGuest = await createPeer(host.spaceKey);
      await performAuth(goodGuest, invitation);
      await host.sink.waitFor(Invitation_State.SUCCESS);

      await waitForCondition({ condition: () => goodGuest.ctx.disposed });
      await waitForCondition({ condition: () => host.ctx.disposed });
    });

    test('multiUse invitation with multiple guests', async () => {
      const host = await createPeer();
      const invitation = await createInvitation(host, { multiUse: true });
      await hostInvitation(host, invitation);

      const guest1 = await createPeer(host.spaceKey);
      await performAuth(guest1, invitation);
      const guest2 = await createPeer(host.spaceKey);
      await performAuth(guest2, invitation);

      await Promise.all([guest1, guest2].map((g) => waitForCondition({ condition: () => g.ctx.disposed })));
      expect(host.ctx.disposed).to.be.false;
    });

    test('invitation success after host error with another host', async () => {
      const host = await createPeer();
      const invitation = await createInvitation(host, { multiUse: true });
      await hostInvitation(host, invitation);
      await createNewHost(invitation);

      const guest = await createPeer(host.spaceKey);
      const codeInput = await failAuth(guest, invitation);
      await waitForCondition({
        condition: () => {
          codeInput.wake(invitation.authCode!);
          return guest.ctx.disposed;
        },
      });
      await guest.sink.waitFor(Invitation_State.SUCCESS);
    });

    test('single guest - many hosts', async () => {
      const hosts: PeerSetup[] = [await createPeer()];
      const [host] = hosts;
      const invitation = await createInvitation(host, { multiUse: true });
      await hostInvitation(host, invitation);
      for (let i = 0; i < 4; i++) {
        hosts.push(await createNewHost(invitation));
      }

      const guest = await createPeer(host.spaceKey);
      await performAuth(guest, invitation);
      await guest.sink.waitFor(Invitation_State.SUCCESS);
      await waitForCondition({ condition: () => guest.ctx.disposed });
    });

    test('guest gives up after trying with three hosts', { timeout: 20_000 }, async () => {
      const hosts: PeerSetup[] = [await createPeer()];
      const [host] = hosts;
      const invitation = await createInvitation(host, { multiUse: true });
      await hostInvitation(host, invitation);
      for (let i = 0; i < 2; i++) {
        hosts.push(await createNewHost(invitation));
      }

      const guest = await createPeer(host.spaceKey);
      const codeInput = await acceptInvitation(guest, invitation);
      while (!guest.ctx.disposed) {
        // `failCodeInput` already paces its own retries via `waitForCondition`, so looping it
        // needs no sleep of its own between attempts.
        await failCodeInput(guest, codeInput, invitation);
      }

      await waitForCondition({ condition: () => guest.sink.lastState === Invitation_State.ERROR });
    });

    test('single host - many guests', async () => {
      const hosts: PeerSetup[] = [await createPeer()];
      const [host] = hosts;
      const invitation = await createInvitation(host, { multiUse: true });
      await hostInvitation(host, invitation);
      const guests = await Promise.all(
        range(5).map(async () => {
          const guest = await createPeer(host.spaceKey);
          await performAuth(guest, invitation);
          return guest;
        }),
      );

      await Promise.all(
        guests.map((g) =>
          waitForCondition({ condition: () => g.ctx.disposed && g.sink.lastState === Invitation_State.SUCCESS }),
        ),
      );
      guests.forEach((g) => {
        expect(g.ctx.disposed).to.be.true;
        expect(g.sink.lastState).to.eq(Invitation_State.SUCCESS);
      });
    });

    test('many guests - many hosts', async () => {
      const hosts: PeerSetup[] = [await createPeer()];
      const [host] = hosts;
      const invitation = await createInvitation(host, { multiUse: true });
      await hostInvitation(host, invitation);
      for (let i = 0; i < 4; i++) {
        hosts.push(await createNewHost(invitation));
      }
      const guests = await Promise.all(
        range(5).map(async () => {
          const guest = await createPeer(host.spaceKey);
          await performAuth(guest, invitation);
          return guest;
        }),
      );
      await Promise.all(
        guests.map((g) =>
          waitForCondition({ condition: () => g.ctx.disposed && g.sink.lastState === Invitation_State.SUCCESS }),
        ),
      );
      guests.forEach((g) => {
        expect(g.ctx.disposed).to.be.true;
        expect(g.sink.lastState).to.eq(Invitation_State.SUCCESS);
      });
    });

    test('single use invitation - many guests - only one admitted', async () => {
      const host = await createPeer();
      const invitation = await createInvitation(host);
      await hostInvitation(host, invitation);
      const guests = await Promise.all(
        range(5).map(async () => {
          const guest = await createPeer(toPublicKey(invitation.spaceKey));
          const authCodeInput2 = await acceptInvitation(guest, invitation);
          authCodeInput2.wake(invitation.authCode!);
          return guest;
        }),
      );

      await waitForCondition({ condition: () => guests.some((g) => g.sink.lastState === Invitation_State.SUCCESS) });
      // Give the other racing guests a bounded window to settle before counting how many were
      // admitted — a guest that loses the race is not guaranteed to reach an explicit ERROR
      // state promptly, so this polls rather than requiring every guest to reach a terminal
      // state, and tolerates the poll's own timeout rather than treating it as a failure.
      await waitForCondition({
        condition: () =>
          guests.every(
            (g) => g.sink.lastState === Invitation_State.SUCCESS || g.sink.lastState === Invitation_State.ERROR,
          ),
        timeout: 200,
      }).catch(() => {});
      const success = guests.filter((g) => g.sink.lastState === Invitation_State.SUCCESS);
      expect(success.length).to.eq(1);
    });
  });

  describe('a guest that used up its codes', () => {
    test('does not keep the host from the next guest', async () => {
      const host = await createPeer();
      const invitation = await createInvitation(host);
      await hostInvitation(host, invitation);

      // With a second one the first is over its reconnect back-off, and so a candidate, before the good guest joins.
      for (let failed = 0; failed < 2; failed++) {
        const badGuest = await createPeer(host.spaceKey);
        await failAuth(badGuest, invitation);
        await badGuest.sink.waitFor(Invitation_State.ERROR);
      }

      const goodGuest = await createPeer(host.spaceKey);
      await performAuth(goodGuest, invitation);
      await waitForCondition({ condition: () => host.ctx.disposed });
      expect(host.sink.lastState).toBe(Invitation_State.SUCCESS);
    });

    test('is admitted once it leaves and accepts the invitation again', async () => {
      const host = await createPeer();
      const invitation = await createInvitation(host);
      await hostInvitation(host, invitation);

      const guest = await createPeer(host.spaceKey);
      await failAuth(guest, invitation);
      await guest.sink.waitFor(Invitation_State.ERROR);

      await performAuth(guest, invitation);
      await waitForCondition({ condition: () => host.ctx.disposed });
      expect(host.sink.lastState).toBe(Invitation_State.SUCCESS);
    });
  });

  // After a tab reload the same peer rejoins before the host has closed its connection to the old tab.
  test('a guest that used up its codes is admitted when it rejoins while its connection is still closing', async () => {
    const host = await createPeer();
    const invitation = await createInvitation(host);
    await hostInvitation(host, invitation);
    const guest = await createPeer(host.spaceKey);
    const reloadedGuest = await createPeer(host.spaceKey, guest.peer);

    const hostSwarm = host.peer.networkManager.getSwarm(requirePublicKey(invitation.swarmKey));
    const peer = guest.peer.networkManager.getPeerInfo();
    const rejoined = new Trigger<number>();
    const next = guest.sink.next.bind(guest.sink);
    guest.sink.next = (update) => {
      next(update);
      // The guest reports the error before it starts to close the connection.
      if (update.state === Invitation_State.ERROR && hostSwarm) {
        const left = hostSwarm.onSwarmEvent(
          create(SwarmEventSchema, {
            topic: invitation.swarmKey,
            event: { case: 'peerLeft', value: create(SwarmEvent_PeerLeftSchema, { peer }) },
          }),
        );
        const available = hostSwarm.onSwarmEvent(
          create(SwarmEventSchema, {
            topic: invitation.swarmKey,
            event: { case: 'peerAvailable', value: create(SwarmEvent_PeerAvailableSchema, { peer }) },
          }),
        );
        void Promise.all([left, available]).then(() => rejoined.wake(hostSwarm.connections.length));
      }
    };
    await failAuth(guest, invitation);
    expect(await rejoined.wait()).toBe(1);

    await performAuth(reloadedGuest, invitation);
    await waitForCondition({ condition: () => host.ctx.disposed });
    expect(host.sink.lastState).toBe(Invitation_State.SUCCESS);
  });

  describeFlaky('guest span', { retry: 3 }, () => {
    let savedBackend: TracingBackend;
    let spans: RecordedSpan[];

    beforeEach(() => {
      savedBackend = TRACE_PROCESSOR.tracingBackend;
      spans = [];
      TRACE_PROCESSOR.tracingBackend = createRecordingBackend(spans);
      // Installing a backend replays the spans earlier tests buffered; only this test's own are under test.
      spans.length = 0;
    });

    afterEach(() => {
      TRACE_PROCESSOR.tracingBackend = savedBackend;
    });

    const guestSpans = () => spans.filter((span) => span.options.name === 'InvitationsHandler.acceptInvitation');

    test('ends with the outcome and the path that admitted the guest', async ({ expect }) => {
      const host = await createPeer();
      const invitation = await createInvitation(host);
      await hostInvitation(host, invitation);

      const guest = await createPeer(host.spaceKey);
      await performAuth(guest, invitation);
      await waitForCondition({ condition: () => guest.ctx.disposed });

      const [span, ...rest] = guestSpans();
      expect(rest).toEqual([]);
      expect(span.options.attributes).toMatchObject({
        'ctx.dxos.invitation.kind': 'SPACE',
        'ctx.dxos.invitation.type': 'DELEGATED',
        'ctx.spaceId': invitation.spaceId,
      });
      expect(span.ended).toBe(true);
      expect(span.endAttributes).toEqual({ 'ctx.outcome': 'success', 'ctx.dxos.invitation.admittedBy': 'peer' });
    });

    test('ends as timed out once a flow that timed out is disposed', async ({ expect }) => {
      const host = await createPeer();
      const invitation = await createInvitation(host, { timeout: 100 });
      await hostInvitation(host, invitation);

      const guest = await createPeer(host.spaceKey);
      await acceptInvitation(guest, invitation);
      await guest.sink.waitFor(Invitation_State.TIMEOUT);
      // A timed-out flow stays open until its caller gives up on it.
      expect(guestSpans()[0].ended).toBe(false);
      await guest.ctx.dispose();

      expect(guestSpans()[0].endAttributes).toEqual({ 'ctx.outcome': 'timeout' });
    });
  });

  const createPeer = async (spaceKey: PublicKey | null = null, reloadOf?: TestPeer): Promise<PeerSetup> => {
    const peer = testBuilder.createPeer();
    if (reloadOf) {
      // The same device, and so the same peer key in the swarm, behind a network stack of its own.
      peer.props.keyring = reloadOf.keyring;
      peer.props.signingContext = reloadOf.identity;
    }
    await peer.createIdentity();
    await openAndClose(peer.echoHost, peer.dataSpaceManager);
    await peer.echoHost.addReplicator(Context.default(), peer.meshEchoReplicator);
    if (spaceKey == null) {
      const space = await peer.dataSpaceManager.createSpace(new Context());
      spaceKey = space.key;
    }
    const invitationHandler = new InvitationsHandler(peer.networkManager, undefined, {
      teleport: { controlHeartbeatInterval: 250 }, // faster peer failure detection
    });
    const protocol = new SpaceInvitationProtocol(peer.dataSpaceManager, peer.identity, peer.keyring, spaceKey);
    const ctx = new Context();
    onTestFinished(async () => {
      await ctx.dispose();
    });
    const sink = newStateUpdateSink();
    return { ctx, sink, peer, protocol, handler: invitationHandler, spaceKey };
  };

  const hostInvitation = async (setup: PeerSetup, invitation: Invitation) => {
    await setup.ctx.dispose();
    setup.ctx = new Context();
    onTestFinished(async () => {
      await setup.ctx.dispose();
    });
    setup.handler.handleInvitationFlow(setup.ctx, setup.sink, setup.protocol, invitation);
  };

  const acceptInvitation = async (setup: PeerSetup, invitation: Invitation): Promise<Trigger<string>> => {
    await setup.ctx.dispose();
    setup.ctx = new Context();
    onTestFinished(async () => {
      await setup.ctx.dispose();
    });
    const authCodeInput = new Trigger<string>();
    setup.handler.acceptInvitation(setup.ctx, setup.sink, setup.protocol, invitation, authCodeInput);
    return authCodeInput;
  };

  const failAuth = async (setup: PeerSetup, invitation: Invitation) => {
    const wrongAuthCodeInput = await acceptInvitation(setup, invitation);
    await setup.sink.waitFor(Invitation_State.READY_FOR_AUTHENTICATION);
    await failCodeInput(setup, wrongAuthCodeInput, invitation);
    return wrongAuthCodeInput;
  };

  const failCodeInput = async (setup: PeerSetup, codeInput: Trigger<string>, invitation: Invitation): Promise<void> => {
    const checkFrom = setup.sink.sink.length;
    await waitForCondition({
      condition: () => {
        codeInput.wake(invitation.authCode + '1');
        return (
          setup.ctx.disposed ||
          setup.sink.hasState(checkFrom, Invitation_State.ERROR) ||
          setup.sink.hasState(checkFrom, Invitation_State.CONNECTED)
        );
      },
      interval: 20,
    });
  };

  const createNewHost = async (invitation: Invitation): Promise<PeerSetup> => {
    const newHost = await createPeer(toPublicKey(invitation.spaceKey));
    await performAuth(newHost, invitation);
    // `hostInvitation` admits further guests into the space, which needs the space's own data
    // pipeline caught up rather than merely the admission credential recorded.
    await newHost.peer.dataSpaceManager.waitUntilSpaceReady(newHost.spaceKey);
    await hostInvitation(newHost, invitation);
    return newHost;
  };

  const performAuth = async (setup: PeerSetup, invitation: Invitation) => {
    const authCodeInput2 = await acceptInvitation(setup, invitation);
    await setup.sink.waitFor(Invitation_State.READY_FOR_AUTHENTICATION);
    authCodeInput2.wake(invitation.authCode!);
    await setup.sink.waitFor(Invitation_State.SUCCESS);
  };

  const newStateUpdateSink = (): StateUpdateSink => {
    const sink: Invitation[] = [];
    const hasState = (startingIndex: number, state: Invitation_State): boolean => {
      return sink
        .slice(startingIndex)
        .map((i) => i.state)
        .includes(state);
    };
    return {
      sink,
      next: sink.push.bind(sink),
      error: () => {},
      complete: () => {},
      hasState,
      get lastState() {
        return sink[sink.length - 1]?.state;
      },
      waitFor: async (state: Invitation_State): Promise<void> => {
        if (sink[sink.length - 1]?.state === state) {
          return;
        }
        const sliceStart = sink.length;
        await waitForCondition({
          condition: () => hasState(sliceStart, state),
        });
      },
    } as any;
  };

  const createInvitation = async (setup: PeerSetup, options?: Partial<Invitation>): Promise<Invitation> => {
    const observable = await setup.peer.invitationsManager.createInvitation(setup.ctx, {
      type: Invitation_Type.DELEGATED,
      kind: Invitation_Kind.SPACE,
      authMethod: Invitation_AuthMethod.SHARED_SECRET,
      spaceKey: fromPublicKey(setup.spaceKey),
      multiUse: false,
      ...options,
    });
    // Cancel to avoid interfering with the direct invitations-handler invocations.
    const invitation = observable.get();
    await setup.peer.invitationsManager.cancelInvitation(invitation);
    return { ...invitation, swarmKey: fromPublicKey(PublicKey.random()) };
  };
});

type RecordedSpan = {
  options: StartSpanOptions;
  ended: boolean;
  endAttributes?: Record<string, any>;
};

const createRecordingBackend = (spans: RecordedSpan[]): TracingBackend => ({
  startSpan: (options) => {
    const span: RecordedSpan = { options, ended: false };
    spans.push(span);
    return {
      end: () => {
        span.ended = true;
      },
      setAttributes: (attributes) => {
        span.endAttributes = { ...span.endAttributes, ...attributes };
      },
    };
  },
});
