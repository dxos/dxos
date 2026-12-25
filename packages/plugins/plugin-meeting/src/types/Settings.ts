//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';
import * as Struct from 'effect/Struct';

export const Settings = Schema.Struct({
  /** Where Start transcription runs a new participant process: on EDGE (the default), or in this tab. */
  processHost: Schema.optional(Schema.Literals(['edge', 'local'])),
  /** Whether the first device in a call starts its transcription without being asked. */
  autoTranscribe: Schema.optional(Schema.Boolean),
  /** Whether Start transcription also makes the routine that keeps the meeting's summary up to date. */
  liveSummary: Schema.optional(Schema.Boolean),
}).mapFields(Struct.map(Schema.mutableKey));

export interface Settings extends Schema.Schema.Type<typeof Settings> {}

/** What the app sets for a user who has not set it. */
export type MeetingOptions = {
  defaultProcessHost?: Settings['processHost'];
  defaultAutoTranscribe?: boolean;
  defaultLiveSummary?: boolean;
};

/** Settings as they apply: a value the user has not set is the app's default. */
export const withDefaults = (
  settings: Settings,
  { defaultProcessHost, defaultAutoTranscribe = false, defaultLiveSummary = false }: MeetingOptions,
): Settings => ({
  ...settings,
  processHost: settings.processHost ?? defaultProcessHost,
  autoTranscribe: settings.autoTranscribe ?? defaultAutoTranscribe,
  liveSummary: settings.liveSummary ?? defaultLiveSummary,
});
