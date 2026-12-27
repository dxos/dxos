//
// Copyright 2025 DXOS.org
//

// @import-as-namespace

import type * as Atom from 'effect/reactivity/Atom';
import type { ComponentType } from 'react';

import * as Capability from '@dxos/app-framework/Capability';
import type * as Translations from '@dxos/app-toolkit/Translations';
import type { Obj } from '@dxos/echo';

import { MeetingNamespace } from '../namespace.ts';
import * as Meeting from './Meeting.ts';
import type * as Settings from './Settings.ts';

export const SettingsAtom = Capability.makeSingleton<Atom.Writable<Settings.Settings>>()(
  `${MeetingNamespace.key}.capability.settings`,
);

export type MeetingState = {
  activeMeeting?: Meeting.Meeting;
};

export type MeetingStateStore = {
  stateAtom: Atom.Writable<MeetingState>;
  get state(): MeetingState;
  updateState: (updater: (current: MeetingState) => MeetingState) => void;
};

export const State = Capability.makeSingleton<MeetingStateStore>()(`${MeetingNamespace.key}.capability.state`);

/** Props of a {@link Tab}'s component. */
export type TabProps = {
  role?: string;
  attendableId: string;
  /** The meeting whose article shows the tab. */
  subject: Meeting.Meeting;
  /** The meeting's attachment that the tab's `match` claims; absent until the tab attaches one. */
  attachment?: Obj.Unknown;
  /** Adds `object` to the meeting's database and attachments, after which it is the tab's `attachment`. */
  attach: (object: Obj.Unknown) => void;
};

/** A tab another plugin adds to the meeting article (e.g. a whiteboard). The meeting keeps whatever the tab attaches. */
export type Tab = Readonly<{
  /** Unique among the meeting's tabs. */
  id: string;
  label: Translations.Label;
  icon: string;
  /** Whether one of the meeting's attachments is this tab's; the first match is the tab's `attachment`. */
  match: (object: Obj.Unknown) => boolean;
  component: ComponentType<TabProps>;
}>;

export const Tab = Capability.make<Tab>()(`${MeetingNamespace.key}.capability.tab`);
