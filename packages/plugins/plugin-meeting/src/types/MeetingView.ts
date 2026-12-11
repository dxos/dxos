//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

import { ViewState } from '@dxos/react-ui-attention/types';

export const State = Schema.Struct({
  /** A built-in tab (`notes`, `transcript`, `summary`, `call`) or the id of an `AppCapabilities.ObjectTab`. */
  tab: Schema.String,
});
export type State = Schema.Schema.Type<typeof State>;

/** The tab a meeting article shows, keyed by the meeting's EID and kept per device. A follower takes the leader's. */
export const aspect: ViewState.Aspect<State> = ViewState.define<State>({
  key: 'org.dxos.plugin.meeting.meeting',
  backend: 'local',
  schema: State,
  defaultValue: () => ({ tab: 'notes' }),
  follow: 'write',
});

/**
 * The tab a meeting shows as a companion, under the EID of the object it sits beside (the meeting itself in its call,
 * or a channel), apart from its article's, so each follows the leader's on its own.
 */
export const companionAspect: ViewState.Aspect<State> = ViewState.define<State>({
  key: 'org.dxos.plugin.meeting.meeting.companion',
  backend: 'local',
  schema: State,
  defaultValue: () => ({ tab: 'notes' }),
  follow: 'write',
});
