//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import type * as Atom from 'effect/reactivity/Atom';

import * as Capability from '@dxos/app-framework/Capability';

import { CodingNamespace } from '../namespace.ts';
import type * as StateModule from './State.ts';

/** What the plugin keeps on this device only. */
export const State = Capability.makeSingleton<Atom.Writable<StateModule.State>>()(
  `${CodingNamespace.key}.capability.state`,
);

/** What lets this app run commands in the folders of the machine it is on. */
export type LocalFolders = {
  /** Who runs them, such as the desktop app or a dev server. */
  readonly name: string;
};

/**
 * Contributed by a host that reaches the folders of the machine the app is on. The folder fields show while there is
 * one, as a folder means nothing in a web page on its own.
 */
export const LocalFolders = Capability.make<LocalFolders>()(`${CodingNamespace.key}.capability.localFolders`);
