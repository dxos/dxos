//
// Copyright 2025 DXOS.org
//

import { generateName } from '@dxos/display-name';
import { markupEntities } from '@dxos/pipeline-transcription';
import { type Transcript } from '@dxos/types';

/**
 * Minimal identity shape for byline rendering. Satisfied by the `@dxos/halo`
 * `Space.Member` / `Identity.Info` (flat `did` / `identityKey` / `displayName`).
 */
export type BylineIdentity = {
  did?: string;
  identityKey?: string;
  displayName?: string;
};

const speakerName = (
  identities: readonly BylineIdentity[],
  speaker: Transcript.Speaker | undefined,
): string | undefined => {
  if (!speaker?.actor) {
    return speaker ? `Speaker ${speaker.id}` : 'Speaker';
  }
  const { identityDid, contact, name, email } = speaker.actor;
  const identity = identityDid ? identities.find(({ did }) => did === identityDid) : undefined;
  return (
    identity?.displayName ??
    contact?.target?.fullName ??
    name ??
    email ??
    // The name the rest of the app gives a member who chose none.
    (identity?.identityKey ? generateName(identity.identityKey) : undefined) ??
    identityDid
  );
};

/** A line as markdown: the speaker as a heading over what was said. */
export const renderByline =
  (identities: readonly BylineIdentity[]) =>
  (line: Transcript.Line | Transcript.Gap): string[] =>
    line._tag === 'gap'
      ? ['*Transcription was interrupted; speech may be missing.*', '']
      : // TODO(burdon): Use link/reference markup for users (with popover).
        // TODO(burdon): Color and avatar.
        // TODO(thure): Use an XML tag with the bits needed here.
        [`###### ${speakerName(identities, line.speaker) ?? 'Speaker'}`, markupEntities(line).trim(), ''];
