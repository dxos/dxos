//
// Copyright 2025 DXOS.org
//

import { useMemo } from 'react';

import { type SoundEffect, type SoundEffectPlayer, createSoundEffect } from '../sound/index.ts';

export const useSoundEffect = (effect?: SoundEffect): SoundEffectPlayer => {
  return useMemo(() => createSoundEffect(effect ?? 'Click'), [effect]);
};
