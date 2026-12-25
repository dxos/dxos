//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import type * as Atom from 'effect/reactivity/Atom';

import * as Capability from '@dxos/app-framework/Capability';

import { SupportNamespace } from '../namespace.ts';

export const Settings = Capability.makeSingleton<Atom.Writable<import('./Settings.ts').Settings>>()(
  `${SupportNamespace.key}.capability.settings`,
);

/** Queues reports in local storage and files them as Linear issues in the background. */
export const ReportOutbox = Capability.makeSingleton<import('../outbox/ReportOutbox.ts').ReportOutbox>()(
  `${SupportNamespace.key}.capability.reportOutbox`,
);
