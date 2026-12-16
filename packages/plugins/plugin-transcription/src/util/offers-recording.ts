//
// Copyright 2026 DXOS.org
//

/**
 * Whether a transcript surface offers its own record button. An embedding object (a meeting section, or the call a
 * companion is attached to) owns transcription, and a second recorder would write every line twice.
 */
export const offersRecording = ({ role, companionTo }: { role?: string; companionTo?: unknown }): boolean =>
  role === 'article' && companionTo === undefined;
