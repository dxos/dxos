//
// Copyright 2026 DXOS.org
//

/**
 * Whether a transcript surface offers its own record button. An embedding object (a meeting section, or the call a
 * companion is attached to) owns transcription, and a second recorder would write every line twice.
 *
 * @param role The surface role the transcript renders in; only a standalone `article` records.
 * @param companionTo The object a companion panel is attached to; set when the transcript is a call's companion.
 */
export const offersRecording = ({ role, companionTo }: { role?: string; companionTo?: unknown }): boolean =>
  role === 'article' && companionTo === undefined;
