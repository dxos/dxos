//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';
import * as Struct from 'effect/Struct';

import { ViewState } from '@dxos/react-ui-attention/types';

export const EDITOR_MODES = ['markdown', 'slide', 'template'] as const;

export type EditorMode = (typeof EDITOR_MODES)[number];

export const State = Schema.Struct({
  /** Whether the slide is edited as markdown, on the slide itself (a box per region of its page), or its page is. */
  mode: Schema.Literals(EDITOR_MODES),
}).mapFields(Struct.map(Schema.mutableKey));

export type State = Schema.Schema.Type<typeof State>;

/** Per-user slide editor mode, kept locally and shared by every slide this user edits. */
export const aspect: ViewState.Aspect<State> = ViewState.define<State>({
  // Not `presenter-slide-editor`, whose stored values have another shape.
  key: 'presenter-slide-editor-mode',
  backend: 'local',
  schema: State,
  defaultValue: () => ({ mode: 'markdown' }),
});

/** The view-state context for the editor layout: one for all slides, so a choice carries from slide to slide. */
export const CONTEXT = 'presenter-slide-editor';

/** The companion variant that shows the rendered slide beside its editor. */
export const COMPANION_VARIANT = 'slide-preview';
