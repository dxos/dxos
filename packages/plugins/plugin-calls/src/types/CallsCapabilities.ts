//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import type * as Atom from 'effect/reactivity/Atom';

import * as Capability from '@dxos/app-framework/Capability';
import { type RealtimeKitSessionApi } from '@dxos/av';
import { type MenuActionProperties } from '@dxos/ui-types';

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
  /** Establish a live session for the given room id. */
  join: (roomId: string) => Promise<void>;
  /** Tear down the current live session. */
  leave: () => Promise<void>;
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
