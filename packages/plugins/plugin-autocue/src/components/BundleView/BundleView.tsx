//
// Copyright 2026 DXOS.org
//

import React, { useState } from 'react';

import { PlayerSidePanel, type PlayerView } from '@dxos/autocue/player';

import { BundleStatus } from '../BundlePlayer/index.ts';
import { useBundleSession } from '../BundleSession/index.ts';

export type BundleViewProps = {
  /** The session shared with the player (the Flow object's id). */
  id: string;
  url?: string;
  /** The companion's attendable id: its tabs read as current while the plank is attended. */
  attendableId: string;
};

/**
 * The player's side panel (chapters, spec, recording, prompt, script) as one companion with its own tab bar: it follows
 * the demo and chapter on screen in the player with the same session, and seeks it.
 */
export const BundleView = ({ id, url, attendableId }: BundleViewProps) => {
  const session = useBundleSession(id, url);
  const [view, setView] = useState<PlayerView>('chapters');
  return (
    <BundleStatus url={url} bundle={session.bundle}>
      {(manifest) => {
        const demo = session.player?.demo ?? manifest.demos[0];
        if (!demo) {
          return null;
        }

        return (
          <PlayerSidePanel
            demo={demo}
            view={view}
            onViewChange={setView}
            chapter={session.player?.chapter ?? -1}
            onSelectChapter={(index) => session.controller?.seekChapter(index)}
            attendableId={attendableId}
          />
        );
      }}
    </BundleStatus>
  );
};
