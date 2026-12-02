//
// Copyright 2026 DXOS.org
//

import React from 'react';

import { PlayerPanel, type PlayerView } from '@dxos/autocue/player';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';

import { BundleStatus } from '../BundlePlayer/index.ts';
import { useBundleSession } from '../BundleSession/index.ts';

export type BundleViewProps = {
  /** The session shared with the player (the Demo object's id). */
  id: string;
  url?: string;
  view: PlayerView;
};

/**
 * One of the player's side panel views (chapters, spec, …) as a companion: it follows the demo and chapter on screen in
 * the player with the same session, and seeks it.
 */
export const BundleView = ({ id, url, view }: BundleViewProps) => {
  const session = useBundleSession(id, url);
  return (
    <BundleStatus url={url} bundle={session.bundle}>
      {(manifest) => {
        const demo = session.player?.demo ?? manifest.demos[0];
        if (!demo) {
          return null;
        }

        return (
          <ScrollArea.Root orientation='vertical'>
            <ScrollArea.Viewport>
              <PlayerPanel
                demo={demo}
                view={view}
                chapter={session.player?.chapter ?? -1}
                onSelectChapter={(index) => session.controller?.seekChapter(index)}
              />
            </ScrollArea.Viewport>
          </ScrollArea.Root>
        );
      }}
    </BundleStatus>
  );
};
