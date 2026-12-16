//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Avatar from '@dxos/react-ui/Avatar';
import { hexToFallback } from '@dxos/util';

export type ParticipantAvatarProps = {
  /** Hex identity key; its hue and emoji are the ones presence draws for the same person. */
  identityKey?: string;
  /** The hue and emoji the person chose in their profile, which win over the key's. */
  hue?: string;
  emoji?: string;
  /** Shown as initials when the participant has no identity key. */
  name?: string;
};

/** A participant whose camera is off: the identity avatar the rest of the app shows for them, centred in the tile. */
export const ParticipantAvatar = ({ identityKey, hue, emoji, name }: ParticipantAvatarProps) => {
  const fallback = identityKey ? hexToFallback(identityKey) : undefined;
  return (
    <div className='dx-cover grid place-items-center' data-testid='calls.participant.avatar'>
      <div className='w-1/5 min-w-10 max-w-24'>
        <Avatar.Root
          fill
          hue={Avatar.toAvatarHue(hue || fallback?.hue)}
          fallback={emoji || fallback?.emoji || name}
          label={name}
        />
      </div>
    </div>
  );
};
