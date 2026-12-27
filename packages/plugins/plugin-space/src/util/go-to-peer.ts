//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Schedule from 'effect/Schedule';

import * as Capability from '@dxos/app-framework/Capability';
import * as AppGraph from '@dxos/app-graph/AppGraph';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as GraphPath from '@dxos/app-toolkit/GraphPath';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import * as Operation from '@dxos/compute/Operation';
import { type Key, Obj } from '@dxos/echo';
import { EID } from '@dxos/keys';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';

import { type PeerDecks, type PeerFocus, getPeerPlankPath, getPresenceKeyFromPath } from './presence.ts';

/** How often Go to asks a plank it opened to reveal the peer's anchor, until the follow's mount window ends. */
const REVEAL_RETRY = Schedule.spaced('100 millis').pipe(
  Schedule.upTo({ duration: AppCapabilities.FOLLOW_MOUNT_TIMEOUT }),
);

const loadObject = Effect.fnUntraced(function* (spaceId: Key.SpaceId, key: EID.EID) {
  const client = yield* Capability.get(ClientCapabilities.Client);
  const space = client.spaces.get().find((space) => space.id === spaceId);
  return space && (yield* Effect.promise(() => space.db.makeRef(key).tryLoad()));
});

export type GoToPeerFocusProps = {
  spaceId: Key.SpaceId;
  identityKey: string;
  focus: PeerFocus;
  /** The paths open in this session's deck. */
  active: readonly string[];
  peerDecks: PeerDecks;
  locators: readonly AppCapabilities.Locator[];
};

/** Opens the object a peer attends, where they have it open, and reveals where they are in it. */
export const goToPeerFocus = Effect.fnUntraced(function* ({
  spaceId,
  identityKey,
  focus,
  active,
  peerDecks,
  locators,
}: GoToPeerFocusProps) {
  // A peer on the space's Home attends the space itself, whose key names no object.
  if (!EID.getEntityId(focus.key)) {
    yield* Operation.invoke(LayoutOperation.Open, { subject: [GraphPath.getSpaceHomePath(spaceId)] });
    return;
  }

  const openPath = active.find((path) => getPresenceKeyFromPath(path) === focus.key);
  // At the path the session has the object open at, so the navtree shows it where the peer does.
  const peerPath = getPeerPlankPath(peerDecks, spaceId, identityKey, focus.sessionId, focus.key);
  const anchor = focus.location?.selection ?? focus.location?.viewport;

  // An open object is read from its graph node without waiting, so the reveal's focus is the last word.
  const { graph } = yield* Capability.get(AppCapabilities.AppGraph);
  const openObject = openPath && Option.getOrUndefined(AppGraph.getNode(graph, openPath))?.data;
  const object = Obj.isObject(openObject) ? openObject : yield* loadObject(spaceId, focus.key);
  if (!Obj.isObject(object)) {
    return;
  }

  const path = openPath ?? peerPath ?? GraphPath.getObjectPathFromObject(object);
  const locator = locators.find(({ id }) => id === Obj.getTypename(object));
  if (!openPath) {
    yield* Operation.invoke(LayoutOperation.Open, { subject: [path] });
  } else if (!locator || !anchor) {
    yield* Operation.invoke(LayoutOperation.ScrollIntoView, { subject: path });
  }

  // A plank it just opened reveals nothing until it mounts, so the reveal is asked again until then.
  if (locator && anchor) {
    yield* Operation.invoke(locator.reveal, { subject: path, anchor }).pipe(
      Effect.repeat({ schedule: REVEAL_RETRY, until: (revealed) => revealed }),
    );
  }
});
