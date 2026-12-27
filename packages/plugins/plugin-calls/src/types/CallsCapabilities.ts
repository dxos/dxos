//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import type * as Atom from 'effect/reactivity/Atom';

import * as Capability from '@dxos/app-framework/Capability';
import { type RealtimeKitSessionApi } from '@dxos/av';
import { type Label, type MenuActionProperties } from '@dxos/ui-types';

import { type CallManager as CallManagerImpl } from '../calls/index.ts';
import { CallsNamespace } from '../namespace.ts';
import type * as CallsService from './CallsService.ts';
import type * as MediaServiceModule from './MediaService.ts';

/** The call manager; plugins that react to a call subscribe to its events (`roomJoined`, `left`, `transcript`, …). */
export const Manager = Capability.makeSingleton<CallManagerImpl>()(`${CallsNamespace.key}.capability.callManager`);

/** The device's one RealtimeKit SDK session, shared by `CallManager` and the local `CallsService`. */
export const Session = Capability.makeSingleton<RealtimeKitSessionApi>()(`${CallsNamespace.key}.capability.session`);

/** The device's media: capture, published and remote tracks, over the shared SDK session. */
export const MediaService = Capability.makeSingleton<MediaServiceModule.Service>()(
  `${CallsNamespace.key}.capability.mediaService`,
);

/** The app's `CallsService`: meeting administration and listening to a meeting's transcription. */
export const Calls = Capability.makeSingleton<CallsService.Client>()(`${CallsNamespace.key}.capability.callsService`);

/**
 * Pluggable live-transport for a call, keyed by `kind`. A call is identified by
 * its room id (the anchor object's URI), so join/leave need no persisted state.
 * The built-in Cloudflare provider wraps `CallManager` + `CallsService`.
 */
export type CallTransportProvider = {
  /** Stable provider id, e.g. `org.dxos.call.transport.cloudflare`. */
  kind: string;
  /** Human-readable label. */
  label: string;
  /**
   * Establish a live session for the given room id; a failure is shown to the user, and rejects. A user without a
   * display name is asked for one first: this then resolves with no session, and the join follows once they save it,
   * unless another join was asked for meanwhile.
   */
  join: (roomId: string) => Promise<void>;
  /** Tear down the current live session. */
  leave: () => Promise<void>;
  /**
   * Why nobody can join now, shown on a disabled control; `undefined` while a join can be tried. Each atom checks for
   * itself, so a control makes one when it is shown.
   */
  makeUnavailable?: () => Atom.Atom<Label | undefined>;
};

// Multi: consumers (`plugin-thread`, `plugin-meeting`) read the full registry via
// `useCapabilities`/`getAll` to check availability and pick a provider.
export const CallTransportProvider = Capability.make<CallTransportProvider>()(
  `${CallsNamespace.key}.capability.callTransportProvider`,
);

export type Call = { roomId: string };

/** An item a plugin offers in a call's menu. */
export type CallMenuItem = {
  /** Unique among the call's items. */
  id: string;
  properties: MenuActionProperties;
  run: () => void | Promise<void>;
};

/**
 * Items another plugin adds to the menu of a call article (e.g. transcription), so calls need not know about them.
 * The atom is empty for a room an item does not apply to.
 */
export type CallMenu = {
  items: (roomId: string) => Atom.Atom<CallMenuItem[]>;
};

// Multi: every contributing plugin's items are shown.
export const CallMenu = Capability.make<CallMenu>()(`${CallsNamespace.key}.capability.callMenu`);

/** What a participant is doing, as a short tag on its tile. */
export type ParticipantStatusValue = {
  /** Stable name of the status, which a test reads off the tile. */
  id: string;
  label: Label;
  /** The participant is busy with it now, so the tag draws attention. */
  active?: boolean;
};

/**
 * A status another plugin shows on a participant's tile (e.g. plugin-meeting's Listening/Working on the agent's), so
 * calls need not know what it means. It is this device's own reading: nothing is shared with the call. The atom is
 * undefined for a participant the contributor has nothing to say about.
 */
export type ParticipantStatus = {
  /** `participantId` is the tile's device (`UserState.id`). */
  status: (participantId: string) => Atom.Atom<ParticipantStatusValue | undefined>;
};

// Multi: the first contribution with a status for a participant is shown.
export const ParticipantStatus = CallsNamespace.make<ParticipantStatus>()('participantStatus');
